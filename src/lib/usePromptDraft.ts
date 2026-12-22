// Shared prompt-draft contract for the prompt page. Split from
// PromptDraftProvider.tsx (component-only module) so Fast Refresh keeps
// working and eslint's react-refresh rule stays satisfied.
import { createContext, useContext } from 'react'

export type PromptDraftFile = {
  id: string
  name: string
  content: string
  size: number
}

export type PromptDraftValue = {
  prompt: string
  setPrompt: (value: string) => void
  files: PromptDraftFile[]
  setFiles: (updater: (current: PromptDraftFile[]) => PromptDraftFile[]) => void
  nextFileId: () => string
}

export const PromptDraftContext = createContext<PromptDraftValue | null>(null)

/** Read the shared prompt draft. Throws when the provider is missing. */
export function usePromptDraft(): PromptDraftValue {
  const context = useContext(PromptDraftContext)
  if (!context) {
    throw new Error('usePromptDraft must be used inside <PromptDraftProvider>.')
  }
  return context
}
