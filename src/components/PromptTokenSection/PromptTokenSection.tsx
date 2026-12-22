import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Text } from "@chakra-ui/react";
import {
  CheckIcon,
  FileIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from "../icons";
import { ProviderMark } from "../ProviderMark";
import { useModelSelection } from "../../lib/useModelSelection";
import { MAX_SELECTED } from "../../lib/modelCatalog";
import {
  usePromptDraft,
  type PromptDraftFile as PromptFile,
} from "../../lib/usePromptDraft";
import { makeFx, pricePerMillion, type Fx } from "../../lib/pricing";
import {
  countTokensForFamily,
  costForTokens,
  describeTokenizer,
  ESTIMATE_TOKENIZER,
  formatExactTokens,
  formatTokenCost,
  isTokenizerUnavailable,
  serializeAttachment,
  type TokenizerDescriptor,
  type TokenizerFamily,
} from "../../lib/tokenizer";
import "./PromptTokenSection.css";

/** Per-file ceiling: a 2 MB source file is already ~500K tokens, far past most prompts. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 20;

type PromptPart = {
  id: string;
  kind: "prompt" | "file";
  label: string;
  text: string;
};

/** Token counts keyed by family, then by part id ('prompt' or a file id). */
type FamilyCounts = Partial<Record<TokenizerFamily, Record<string, number>>>;

const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * A descriptor's exactness, downgraded when the family's tokenizer chunk
 * failed to load and its counts fell back to the chars ÷ 4 estimate. Read
 * during render: a failure happens inside the count effect, whose setResult
 * triggers the re-render that picks the downgrade up.
 */
const isExactTokenizer = (tokenizer: TokenizerDescriptor): boolean =>
  tokenizer.exact && !isTokenizerUnavailable(tokenizer.family);

/**
 * Prompt token calculator: counts the user's prompt plus any attached text/code
 * files (their contents are sent as input context, so they count as input
 * tokens) and prices that input against the selected models.
 *
 * Token counts depend on the model family, so every selected model is counted
 * with its own tokenizer (real BPE/vocabulary where bundled, chars ÷ 4 estimate
 * otherwise — see src/lib/tokenizer.ts).
 */
export function PromptTokenSection({ fx = makeFx("USD") }: { fx?: Fx } = {}) {
  const {
    models,
    status,
    errorMessage,
    retry,
    selectedIds,
    selectedModels,
    toggleModel,
  } = useModelSelection();
  const {
    prompt,
    setPrompt,
    files,
    setFiles,
    nextFileId,
  } = usePromptDraft();
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{
    parts: PromptPart[];
    families: TokenizerFamily[];
    counts: FamilyCounts;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);

  // The prompt and each attached file are separate parts: the total is their
  // sum, and the breakdown can show each one. File content is wrapped with its
  // name so the framing tokens are counted too.
  // File parts depend only on `files`, so typing in the prompt box does not
  // re-serialize every attached file (which would copy up to 40 MB per
  // keystroke and invalidate the token count cache below).
  const fileParts = useMemo<PromptPart[]>(() =>
    files.map((file) => ({
      id: file.id,
      kind: "file",
      label: file.name,
      text: serializeAttachment(file.name, file.content),
    })),
    [files],
  );

  const parts = useMemo<PromptPart[]>(() => {
    if (prompt.length === 0) return fileParts;
    return [
      { id: "prompt", kind: "prompt", label: "Prompt", text: prompt },
      ...fileParts,
    ];
  }, [prompt, fileParts]);

  const modelTokenizers = useMemo(
    () =>
      selectedModels.map((model) => ({
        model,
        tokenizer: describeTokenizer(model),
      })),
    [selectedModels],
  );

  // The first selected model drives the headline total and breakdown. With no
  // selection (or before the catalog loads) fall back to the estimate so the
  // page still counts tokens.
  const primaryTokenizer = modelTokenizers[0]?.tokenizer ?? ESTIMATE_TOKENIZER;

  const atLimit = selectedIds.length >= MAX_SELECTED;

  const filteredModels = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return models;
    return models.filter((model) =>
      `${model.displayName} ${model.fullName} ${model.provider}`
        .toLowerCase()
        .includes(q),
    );
  }, [models, query]);

  // Close the add-model popover on outside click or Escape, returning focus to
  // the button that opened it.
  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        // Restore focus only when it was inside the picker (e.g. on the search
        // input). If the click landed on another focusable control, focus
        // belongs where the user put it.
        if (pickerRef.current.contains(document.activeElement)) {
          addButtonRef.current?.focus();
        }
        setPickerOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPickerOpen(false);
        addButtonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen]);

  // A file dropped anywhere outside the dropzone would otherwise make the
  // browser leave the page and open the file. While this section is mounted,
  // mark the whole document as a no-op drop target (the dropzone's own
  // handlers still run and add the files).
  useEffect(() => {
    const preventDefault = (event: DragEvent) => {
      event.preventDefault();
    };
    document.addEventListener("dragover", preventDefault);
    document.addEventListener("drop", preventDefault);
    return () => {
      document.removeEventListener("dragover", preventDefault);
      document.removeEventListener("drop", preventDefault);
    };
  }, []);

  const families = useMemo(() => {
    const set = new Set<TokenizerFamily>([primaryTokenizer.family]);
    for (const entry of modelTokenizers) set.add(entry.tokenizer.family);
    return Array.from(set);
  }, [modelTokenizers, primaryTokenizer.family]);

  // Recount when the text or the set of needed tokenizers changes. The recount
  // is debounced so fast typing doesn't queue a full pass per keystroke, and
  // counts are cached per part id + family keyed by the exact text: unchanged
  // files are never re-tokenized while the prompt changes. The real tokenizers
  // are synchronous BPE work, so avoiding redundant passes is what keeps the
  // main thread responsive.
  const countCacheRef = useRef(
    new Map<
      string,
      { text: string; counts: Partial<Record<TokenizerFamily, number>> }
    >(),
  );

  useEffect(() => {
    if (parts.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const run = async () => {
        const cache = countCacheRef.current;
        const liveIds = new Set(parts.map((part) => part.id));
        for (const id of Array.from(cache.keys())) {
          if (!liveIds.has(id)) cache.delete(id);
        }
        const next: FamilyCounts = {};
        for (const family of families) {
          const perPart: Record<string, number> = {};
          for (const part of parts) {
            const cached = cache.get(part.id);
            if (cached && cached.text === part.text && cached.counts[family] !== undefined) {
              perPart[part.id] = cached.counts[family] as number;
              continue;
            }
            const tokens = await countTokensForFamily(part.text, family);
            if (cancelled) return;
            perPart[part.id] = tokens;
            const sameText = cached && cached.text === part.text;
            cache.set(part.id, {
              text: part.text,
              counts: {
                ...(sameText ? cached.counts : {}),
                [family]: tokens,
              },
            });
          }
          next[family] = perPart;
        }
        if (cancelled) return;
        setResult({ parts, families, counts: next });
      };
      void run();
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [parts, families]);

  // Results are tagged with the exact `parts`/`families` they were computed
  // from, so a stale render (or the empty state) can be detected by reference
  // without extra state writes in the effect.
  const isFresh =
    result !== null && result.parts === parts && result.families === families;
  const counting = parts.length > 0 && !isFresh;

  /**
   * A part's count is only rendered when it was computed from this exact
   * text. While a recount is in flight, untouched parts (files the user did
   * not change) keep their cached number; an edited prompt or a newly added
   * file has no honest count yet and reads as pending (undefined → "…" in
   * the UI) instead of showing the previous result — or a definite-looking
   * 0 — as an exact figure.
   */
  const countForPart = (
    family: TokenizerFamily,
    part: PromptPart,
  ): number | undefined => {
    if (parts.length === 0) return 0;
    if (result === null) return undefined;
    if (isFresh) return result.counts[family]?.[part.id];
    const previous = result.parts.find(
      (candidate) => candidate.id === part.id && candidate.text === part.text,
    );
    return previous ? result.counts[family]?.[part.id] : undefined;
  };

  const addFiles = useCallback(
    async (incoming: File[]) => {
      // Files beyond the remaining room are rejected up front: reading a file
      // (up to 2 MB) only to discard it is wasted I/O. The hard cap is
      // enforced again inside the setFiles updater, because two overlapping
      // drops/picks can both start from this same `files.length` while their
      // reads are in flight and would otherwise each append a full batch.
      const room = Math.max(0, MAX_FILES - files.length);
      const toRead = incoming.slice(0, room);
      const unread = incoming.length - toRead.length;
      // Each file's read is independent async I/O, so the batch is read in
      // parallel instead of serializing a multi-file drop.
      const outcomes = await Promise.allSettled(
        toRead.map(async (file): Promise<PromptFile> => {
          if (file.size > MAX_FILE_BYTES) {
            throw new Error(
              `${file.name} is larger than ${MAX_FILE_BYTES / (1024 * 1024)} MB.`,
            );
          }
          let content: string;
          try {
            content = await file.text();
          } catch {
            throw new Error(`Could not read ${file.name}.`);
          }
          // NUL bytes are the cheap binary-file tell; text and source files never contain them.
          if (content.includes("\u0000")) {
            throw new Error(
              `${file.name} looks like a binary file — attach text or code files.`,
            );
          }
          return {
            id: nextFileId(),
            name: file.name,
            content,
            size: file.size,
          };
        }),
      );
      const errors: string[] = [];
      const accepted: PromptFile[] = [];
      for (const outcome of outcomes) {
        if (outcome.status === "fulfilled") accepted.push(outcome.value);
        else
          errors.push(
            outcome.reason instanceof Error
              ? outcome.reason.message
              : "Could not read a file.",
          );
      }
      if (unread > 0) {
        errors.push(`Only ${MAX_FILES} files can be attached — ${unread} skipped.`);
      }
      if (accepted.length > 0) {
        setFiles((current) => {
          const roomNow = MAX_FILES - current.length;
          if (roomNow <= 0) return current;
          return [...current, ...accepted.slice(0, roomNow)];
        });
      }
      setFileError(errors.join(" "));
    },
    [files.length, nextFileId, setFiles],
  );

  const onFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    // Reset so picking the same file again still fires a change event.
    event.target.value = "";
    if (picked.length > 0) void addFiles(picked);
  };

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) void addFiles(dropped);
  };

  const removeFile = (id: string) => {
    setFiles((current) => current.filter((file) => file.id !== id));
    // A freed slot can invalidate "N skipped"-style messages; clearing keeps
    // the alert from lingering after the condition no longer holds.
    setFileError("");
  };

  const hasContent = parts.length > 0;

  const totalForFamily = (family: TokenizerFamily): number =>
    parts.reduce((sum, part) => sum + (countForPart(family, part) ?? 0), 0);
  // True while any part still lacks a count computed from its current text —
  // the signal for the "…" placeholders in the summary, breakdown, and table.
  const pendingForFamily = (family: TokenizerFamily): boolean =>
    counting && parts.some((part) => countForPart(family, part) === undefined);

  const primaryPending = pendingForFamily(primaryTokenizer.family);
  const totalTokens = totalForFamily(primaryTokenizer.family);
  const promptPart = parts.find((part) => part.id === "prompt");
  const promptTokens = promptPart
    ? (countForPart(primaryTokenizer.family, promptPart) ?? 0)
    : 0;
  const promptShare = totalTokens > 0 ? (promptTokens / totalTokens) * 100 : 0;

  const formatTotalTokens = (): string => {
    if (!hasContent) return "0";
    if (primaryPending) return "…";
    return formatExactTokens(totalTokens);
  };

  let emptyMessage = "No models selected. Use “Add model” to price this prompt.";
  if (status === "loading") emptyMessage = "Loading the model catalog…";
  else if (status === "error") emptyMessage = errorMessage || "Could not load the model catalog.";

  return (
    <Box
      as="section"
      className="prompt-section"
      aria-labelledby="prompt-title"
      aria-busy={counting}
    >
      <div className="prompt-intro">
        <Text className="prompt-eyebrow">Prompt tokens</Text>
        <Text id="prompt-title" className="prompt-title">
          How many tokens is your prompt?
        </Text>
        <Text className="prompt-description">
          Paste a prompt and attach code or text files. Attached file contents are sent as
          part of the input, so they count as input tokens too.
        </Text>
      </div>

      <div className="prompt-grid">
        <div className="prompt-card prompt-input-card">
          <label htmlFor="prompt-textarea" className="prompt-label">
            Prompt
          </label>
          <textarea
            id="prompt-textarea"
            className="prompt-textarea"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask a question, describe a task, or paste text…"
            spellCheck={false}
          />
          <div className="prompt-field-meta">
            <span>{prompt.length.toLocaleString("en-US")} characters</span>
            {prompt.length > 0 && (
              <button
                type="button"
                className="prompt-link-button"
                onClick={() => setPrompt("")}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="prompt-card prompt-files-card">
          <div className="prompt-files-head">
            <span className="prompt-label">Attached files</span>
            {files.length > 0 && (
              <span className="prompt-files-count">
                {files.length} / {MAX_FILES}
              </span>
            )}
          </div>
          <div
            className={`prompt-dropzone${isDragging ? " is-dragging" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={(event) => {
              // dragleave also fires when the pointer crosses INTO a child of
              // the dropzone (icon, text, button); only clear the state when
              // the pointer actually left the dropzone itself.
              if (
                !event.currentTarget.contains(event.relatedTarget as Node | null)
              ) {
                setIsDragging(false);
              }
            }}
            onDrop={onDrop}
          >
            <UploadIcon className="prompt-dropzone-icon" aria-hidden="true" />
            <p className="prompt-dropzone-text">Drop text or code files here</p>
            <button
              type="button"
              className="prompt-browse-button"
              onClick={() => fileInputRef.current?.click()}
            >
              <PlusIcon aria-hidden="true" />
              Browse files
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="sr-only"
              onChange={onFileInputChange}
              accept="text/*,.txt,.text,.log,.md,.markdown,.rst,.adoc,.json,.jsonl,.ndjson,.csv,.tsv,.xml,.yaml,.yml,.toml,.ini,.cfg,.conf,.env,.properties,.sql,.graphql,.gql,.diff,.patch,.js,.jsx,.mjs,.cjs,.ts,.tsx,.py,.rb,.go,.rs,.java,.kt,.kts,.scala,.swift,.c,.h,.cpp,.hpp,.cc,.cs,.php,.lua,.pl,.r,.dart,.ex,.exs,.erl,.hs,.clj,.vue,.svelte,.html,.htm,.css,.scss,.less,.sh,.bash,.zsh,.fish,.bat,.cmd,.ps1,.dockerfile,.makefile,.gradle,.tex,.gitignore"
            />
          </div>
          {fileError && (
            <p className="prompt-file-error" role="alert">
              {fileError}
            </p>
          )}
          {files.length > 0 && (
            <ul className="prompt-file-list">
              {files.map((file, index) => {
                // fileParts[index] is this file's part — same source array and order.
                const count = countForPart(
                  primaryTokenizer.family,
                  fileParts[index],
                );
                return (
                  <li key={file.id} className="prompt-file-row">
                    <span className="prompt-file-icon" aria-hidden="true">
                      <FileIcon />
                    </span>
                    <span className="prompt-file-copy">
                      <strong>{file.name}</strong>
                      <small>
                        {formatBytes(file.size)} ·{" "}
                        {count === undefined
                          ? `${file.content.length.toLocaleString("en-US")} chars`
                          : `${formatExactTokens(count)} tokens`}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="prompt-file-remove"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => removeFile(file.id)}
                    >
                      <TrashIcon aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="prompt-results">
        <div className="prompt-card prompt-summary-card">
          <div className="prompt-summary-head">
            <span className="prompt-eyebrow">Total input tokens</span>
            <span
              className={`prompt-tokenizer-pill${
                isExactTokenizer(primaryTokenizer) ? "" : " is-estimate"
              }`}
            >
              {primaryTokenizer.label}
              {isExactTokenizer(primaryTokenizer) ? "" : " · estimated"}
            </span>
          </div>
          <div className="prompt-total">
            <span className="prompt-total-value">{formatTotalTokens()}</span>
            <span className="prompt-total-unit">tokens</span>
          </div>
          {hasContent && totalTokens > 0 && (
            <div className="prompt-share" aria-hidden="true">
              <span
                className="prompt-share-prompt"
                style={{ width: `${promptShare}%` }}
              />
              <span
                className="prompt-share-files"
                style={{ width: `${100 - promptShare}%` }}
              />
            </div>
          )}
          <dl className="prompt-breakdown">
            {parts.map((part) => {
              const count = countForPart(primaryTokenizer.family, part);
              return (
                <div key={part.id} className="prompt-breakdown-row">
                  <dt>{part.kind === "prompt" ? "Prompt" : part.label}</dt>
                  <dd>
                    {count === undefined ? "…" : formatExactTokens(count)}
                  </dd>
                </div>
              );
            })}
            <div className="prompt-breakdown-row prompt-breakdown-total">
              <dt>Total input</dt>
              <dd>{primaryPending ? "…" : formatExactTokens(totalTokens)}</dd>
            </div>
          </dl>
          <p className="prompt-note">
            {hasContent
              ? `Counted with ${primaryTokenizer.label}${
                  isExactTokenizer(primaryTokenizer)
                    ? ""
                    : " (chars ÷ 4 estimate)"
                } from the first selected model. File names and wrapper tags are included.`
              : "Paste a prompt or attach a file to see its token count."}
          </p>
        </div>

        <div className="prompt-card prompt-cost-card">
          <div className="prompt-cost-anchor" ref={pickerRef}>
            <div className="prompt-card-head">
              <span className="prompt-label">Input cost by model</span>
              <div className="prompt-cost-actions">
                <span className="prompt-card-sub">
                  {selectedModels.length} / {MAX_SELECTED}
                </span>
                <button
                  type="button"
                  ref={addButtonRef}
                  className="prompt-add-button"
                  aria-expanded={pickerOpen}
                  aria-controls="prompt-model-picker"
                  disabled={status !== "ready"}
                  onClick={() => setPickerOpen((open) => !open)}
                >
                  <PlusIcon aria-hidden="true" />
                  Add model
                </button>
              </div>
            </div>
            {pickerOpen && (
              <div
                id="prompt-model-picker"
                className="prompt-model-picker"
                role="dialog"
                aria-label="Add or remove models"
              >
                {/* Plain toggle buttons: a listbox would promise arrow-key
                    navigation and active-option management that this picker
                    does not implement. aria-pressed carries the selection. */}
                <div className="prompt-picker-search">
                  <SearchIcon aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search models"
                    aria-label="Search models"
                    autoFocus
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                    >
                      <XIcon aria-hidden="true" />
                    </button>
                  )}
                </div>
                <div
                  className="prompt-picker-list"
                  role="group"
                  aria-label="Models"
                >
                  {/* No loading/error states here: the "Add model" button is
                      disabled until the catalog is ready, so the picker can
                      only render with status === "ready" (the section-level
                      empty state surfaces those instead). */}
                  {filteredModels.map((model) => {
                    const isSelected = selectedIds.includes(model.id);
                    const blocked = !isSelected && atLimit;
                    return (
                      <button
                        key={model.id}
                        type="button"
                        aria-pressed={isSelected}
                        className={`prompt-picker-option${isSelected ? " is-selected" : ""}`}
                        disabled={blocked}
                        onClick={() => toggleModel(model.id)}
                      >
                          <ProviderMark provider={model.provider} />
                          <span className="prompt-picker-option-copy">
                            <strong>{model.displayName}</strong>
                            <small>{model.fullName}</small>
                          </span>
                          <span className="prompt-picker-option-action" aria-hidden="true">
                            {isSelected ? <CheckIcon /> : <PlusIcon />}
                          </span>
                        </button>
                      );
                    })}
                  {filteredModels.length === 0 && (
                    <p className="prompt-picker-status">
                      {models.length === 0
                        ? "No models available yet."
                        : `No models match “${query}”.`}
                    </p>
                  )}
                </div>
                <p className="prompt-picker-hint">
                  {atLimit
                    ? `${MAX_SELECTED} models selected. Remove one to compare another.`
                    : `${MAX_SELECTED} models max · click a model to toggle`}
                </p>
              </div>
            )}
          </div>
          {selectedModels.length === 0 ? (
            <p className="prompt-empty">
              {emptyMessage}
              {status === "error" && (
                <>
                  {" "}
                  <button type="button" className="prompt-link-button" onClick={retry}>
                    Try again
                  </button>
                </>
              )}
            </p>
          ) : (
            <div className="prompt-table-wrap">
              <table className="prompt-table">
                <thead>
                  <tr>
                    <th scope="col">Model</th>
                    <th scope="col">Tokenizer</th>
                    <th scope="col" className="is-num">
                      Input tokens
                    </th>
                    <th scope="col" className="is-num">
                      Input cost
                    </th>
                    <th scope="col" className="is-action">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {modelTokenizers.map(({ model, tokenizer }) => {
                    const pending = pendingForFamily(tokenizer.family);
                    const tokens = totalForFamily(tokenizer.family);
                    const cost = costForTokens(
                      tokens,
                      pricePerMillion(model, "input", fx),
                    );
                    return (
                      <tr key={model.id}>
                        <td>
                          <div className="prompt-model-cell">
                            <ProviderMark provider={model.provider} />
                            <div className="prompt-model-copy">
                              <strong>{model.displayName}</strong>
                              <small>{model.fullName}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <span
                            className={`prompt-tokenizer-pill${
                              isExactTokenizer(tokenizer) ? "" : " is-estimate"
                            }`}
                          >
                            {tokenizer.label}
                          </span>
                        </td>
                        <td className="is-num" data-label="Tokens">
                          {pending ? "…" : formatExactTokens(tokens)}
                        </td>
                        <td className="is-num" data-label="Cost">
                          {pending ? "…" : formatTokenCost(cost, fx.currency)}
                        </td>
                        <td className="is-action">
                          <button
                            type="button"
                            className="prompt-row-remove"
                            aria-label={`Remove ${model.displayName}`}
                            onClick={() => toggleModel(model.id)}
                          >
                            <XIcon aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="prompt-note">
            Input tokens only — the model's reply (output) is priced separately. Models marked{" "}
            <em>estimate</em> use a chars ÷ 4 heuristic because no bundled tokenizer matches
            their vocabulary.
          </p>
        </div>
      </div>
    </Box>
  );
}
