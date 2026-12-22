import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Box, Text } from "@chakra-ui/react";
import { FileIcon, PlusIcon, TrashIcon, UploadIcon } from "../icons";
import { ProviderMark } from "../ProviderMark";
import { useModelSelection } from "../../lib/useModelSelection";
import { makeFx, pricePerMillion, type Fx } from "../../lib/pricing";
import {
  countTokensForFamily,
  costForTokens,
  describeTokenizer,
  ESTIMATE_TOKENIZER,
  formatExactTokens,
  formatTokenCost,
  serializeAttachment,
  type TokenizerFamily,
} from "../../lib/tokenizer";
import "./PromptTokenSection.css";

/** Per-file ceiling: a 2 MB source file is already ~500K tokens, far past most prompts. */
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 20;

type PromptFile = {
  id: string;
  name: string;
  content: string;
  size: number;
};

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
 * Prompt token calculator: counts the user's prompt plus any attached text/code
 * files (their contents are sent as input context, so they count as input
 * tokens) and prices that input against the selected models.
 *
 * Token counts depend on the model family, so every selected model is counted
 * with its own tokenizer (real BPE/vocabulary where bundled, chars ÷ 4 estimate
 * otherwise — see src/lib/tokenizer.ts).
 */
export function PromptTokenSection({ fx = makeFx("USD") }: { fx?: Fx } = {}) {
  const { selectedModels, status } = useModelSelection();
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState<PromptFile[]>([]);
  const [fileError, setFileError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [result, setResult] = useState<{
    parts: PromptPart[];
    families: TokenizerFamily[];
    counts: FamilyCounts;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nextFileId = useRef(0);

  // The prompt and each attached file are separate parts: the total is their
  // sum, and the breakdown can show each one. File content is wrapped with its
  // name so the framing tokens are counted too.
  const parts = useMemo<PromptPart[]>(() => {
    const next: PromptPart[] = [];
    if (prompt.length > 0) {
      next.push({ id: "prompt", kind: "prompt", label: "Prompt", text: prompt });
    }
    for (const file of files) {
      next.push({
        id: file.id,
        kind: "file",
        label: file.name,
        text: serializeAttachment(file.name, file.content),
      });
    }
    return next;
  }, [prompt, files]);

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

  const families = useMemo(() => {
    const set = new Set<TokenizerFamily>([primaryTokenizer.family]);
    for (const entry of modelTokenizers) set.add(entry.tokenizer.family);
    return Array.from(set);
  }, [modelTokenizers, primaryTokenizer.family]);

  // Recount whenever the text or the set of needed tokenizers changes. Stale
  // runs are cancelled by the effect cleanup so a fast typist never sees an
  // older count overwrite a newer one.
  useEffect(() => {
    if (parts.length === 0) return;
    let cancelled = false;
    const run = async () => {
      const next: FamilyCounts = {};
      await Promise.all(
        families.map(async (family) => {
          const perPart: Record<string, number> = {};
          for (const part of parts) {
            perPart[part.id] = await countTokensForFamily(part.text, family);
          }
          next[family] = perPart;
        }),
      );
      if (cancelled) return;
      setResult({ parts, families, counts: next });
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [parts, families]);

  // Results are tagged with the exact `parts`/`families` they were computed
  // from, so a stale render (or the empty state) can be detected by reference
  // without extra state writes in the effect.
  const isFresh =
    result !== null && result.parts === parts && result.families === families;
  const counts: FamilyCounts = parts.length === 0 ? {} : (result?.counts ?? {});
  const counting = parts.length > 0 && !isFresh;

  const addFiles = useCallback(
    async (incoming: File[]) => {
      const errors: string[] = [];
      const accepted: PromptFile[] = [];
      for (const file of incoming) {
        if (file.size > MAX_FILE_BYTES) {
          errors.push(`${file.name} is larger than ${MAX_FILE_BYTES / (1024 * 1024)} MB.`);
          continue;
        }
        try {
          const content = await file.text();
          // NUL bytes are the cheap binary-file tell; text and source files never contain them.
          if (content.includes("\u0000")) {
            errors.push(`${file.name} looks like a binary file — attach text or code files.`);
            continue;
          }
          accepted.push({
            id: `file-${nextFileId.current++}`,
            name: file.name,
            content,
            size: file.size,
          });
        } catch {
          errors.push(`Could not read ${file.name}.`);
        }
      }
      const room = Math.max(0, MAX_FILES - files.length);
      if (accepted.length > room) {
        errors.push(`Only ${MAX_FILES} files can be attached — ${accepted.length - room} skipped.`);
      }
      if (room > 0 && accepted.length > 0) {
        const toAdd = accepted.slice(0, room);
        setFiles((current) => [...current, ...toAdd]);
      }
      setFileError(errors.join(" "));
    },
    [files.length],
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
  };

  const hasContent = parts.length > 0;
  const primaryCounts = counts[primaryTokenizer.family];
  const primaryPending = counting && primaryCounts === undefined;

  const tokensForPart = (family: TokenizerFamily, partId: string): number =>
    counts[family]?.[partId] ?? 0;
  const totalForFamily = (family: TokenizerFamily): number =>
    parts.reduce((sum, part) => sum + tokensForPart(family, part.id), 0);

  const totalTokens = totalForFamily(primaryTokenizer.family);
  const promptTokens = tokensForPart(primaryTokenizer.family, "prompt");
  const promptShare = totalTokens > 0 ? (promptTokens / totalTokens) * 100 : 0;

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
            onDragLeave={() => setIsDragging(false)}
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
              {files.map((file) => {
                const count = counts[primaryTokenizer.family]?.[file.id];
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
              className={`prompt-tokenizer-pill${primaryTokenizer.exact ? "" : " is-estimate"}`}
            >
              {primaryTokenizer.label}
              {primaryTokenizer.exact ? "" : " · estimated"}
            </span>
          </div>
          <div className="prompt-total">
            <span className="prompt-total-value">
              {hasContent && !primaryPending ? formatExactTokens(totalTokens) : "0"}
            </span>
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
            {parts.map((part) => (
              <div key={part.id} className="prompt-breakdown-row">
                <dt>{part.kind === "prompt" ? "Prompt" : part.label}</dt>
                <dd>
                  {primaryPending
                    ? "…"
                    : formatExactTokens(tokensForPart(primaryTokenizer.family, part.id))}
                </dd>
              </div>
            ))}
            <div className="prompt-breakdown-row prompt-breakdown-total">
              <dt>Total input</dt>
              <dd>{primaryPending ? "…" : formatExactTokens(totalTokens)}</dd>
            </div>
          </dl>
          <p className="prompt-note">
            {hasContent
              ? `Counted with ${primaryTokenizer.label}${
                  primaryTokenizer.exact ? "" : " (chars ÷ 4 estimate)"
                } from the first selected model. File names and wrapper tags are included.`
              : "Paste a prompt or attach a file to see its token count."}
          </p>
        </div>

        <div className="prompt-card prompt-cost-card">
          <div className="prompt-card-head">
            <span className="prompt-label">Input cost by model</span>
            <span className="prompt-card-sub">Selected models · per 1M input tokens</span>
          </div>
          {selectedModels.length === 0 ? (
            <p className="prompt-empty">
              {status === "loading" ? (
                "Loading the model catalog…"
              ) : (
                <>
                  No models selected.{" "}
                  <a href="#/" className="prompt-inline-link">
                    Pick models on the balance page
                  </a>{" "}
                  to price this prompt.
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
                  </tr>
                </thead>
                <tbody>
                  {modelTokenizers.map(({ model, tokenizer }) => {
                    const pending = counting && counts[tokenizer.family] === undefined;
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
                              tokenizer.exact ? "" : " is-estimate"
                            }`}
                          >
                            {tokenizer.label}
                          </span>
                        </td>
                        <td className="is-num">
                          {pending ? "…" : formatExactTokens(tokens)}
                        </td>
                        <td className="is-num">
                          {pending ? "…" : formatTokenCost(cost, fx.currency)}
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
