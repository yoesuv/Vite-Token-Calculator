// Owns the prompt-page draft (prompt text + attached files) so it survives
// navigating away to the balance page and back, since only one route renders
// at a time. The draft is also mirrored to sessionStorage so a reload in the
// same tab restores it. Storage is best-effort: large attachments may exceed
// the quota, in which case only the prompt text is kept (or nothing at all)
// rather than breaking the page.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  PromptDraftContext,
  type PromptDraftFile,
  type PromptDraftValue,
} from './usePromptDraft'

const STORAGE_KEY = 'prompt-draft-v1'

/** Above this many characters the draft is stored without file contents. */
const STORAGE_CHAR_BUDGET = 3_000_000

const EMPTY_DRAFT = { prompt: '', files: [] as PromptDraftFile[] }

const isDraftFile = (value: unknown): value is PromptDraftFile => {
  if (typeof value !== 'object' || value === null) return false
  const file = value as Record<string, unknown>
  return (
    typeof file.id === 'string' &&
    typeof file.name === 'string' &&
    typeof file.content === 'string' &&
    typeof file.size === 'number'
  )
}

const readDraft = (): { prompt: string; files: PromptDraftFile[] } => {
  if (typeof window === 'undefined') return EMPTY_DRAFT
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return EMPTY_DRAFT
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return EMPTY_DRAFT
    const draft = parsed as Record<string, unknown>
    const prompt = typeof draft.prompt === 'string' ? draft.prompt : ''
    const files = Array.isArray(draft.files) ? draft.files.filter(isDraftFile) : []
    return { prompt, files }
  } catch {
    return EMPTY_DRAFT
  }
}

const writeDraft = (prompt: string, files: PromptDraftFile[]) => {
  try {
    const contentChars =
      prompt.length + files.reduce((sum, file) => sum + file.content.length, 0)
    const payload =
      contentChars > STORAGE_CHAR_BUDGET ? { prompt, files: [] } : { prompt, files }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    try {
      // Quota exceeded (or storage blocked): keep at least the prompt text.
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ prompt, files: [] }))
    } catch {
      // Storage unavailable — the in-memory context still keeps the draft for
      // route switches; only a reload will lose it.
    }
  }
}

export function PromptDraftProvider({ children }: { children: ReactNode }) {
  // Lazy initializers read sessionStorage once on mount.
  const [initial] = useState(readDraft)
  const [prompt, setPromptState] = useState(initial.prompt)
  const [files, setFilesState] = useState<PromptDraftFile[]>(initial.files)
  const fileCounter = useRef(initial.files.length)

  // Debounced so typing doesn't serialize and write on every keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => writeDraft(prompt, files), 300)
    return () => window.clearTimeout(timer)
  }, [prompt, files])

  const setPrompt = useCallback((value: string) => setPromptState(value), [])

  const setFiles = useCallback(
    (updater: (current: PromptDraftFile[]) => PromptDraftFile[]) => {
      setFilesState(updater)
    },
    [],
  )

  const nextFileId = useCallback(() => {
    fileCounter.current += 1
    return `file-${Date.now().toString(36)}-${fileCounter.current}`
  }, [])

  const value = useMemo<PromptDraftValue>(
    () => ({ prompt, setPrompt, files, setFiles, nextFileId }),
    [prompt, setPrompt, files, setFiles, nextFileId],
  )

  return (
    <PromptDraftContext.Provider value={value}>
      {children}
    </PromptDraftContext.Provider>
  )
}
