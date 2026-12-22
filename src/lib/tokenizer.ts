// Token counting for prompts and attached text/code files.
//
// Different model families use different tokenizers, so a single "token count"
// is never exact across the whole catalog. This module maps each catalog model
// to the closest tokenizer family:
//   - OpenAI models → gpt-tokenizer (o200k_base / cl100k_base), exact BPE counts
//   - Anthropic Claude → @lenml/tokenizer-claude, exact Claude vocabulary counts
//   - everything else → a chars ÷ 4 estimate (labelled as an estimate in the UI)
//
// The real tokenizers are large vocab tables (~1–3 MB each), so they are loaded
// with dynamic `import()` on first use and cached for the session. The estimate
// needs no dependency and keeps the page usable even if a chunk fails to load.

import { currencyConfig, formatMoney, type Currency } from './pricing.ts'

export type TokenizerFamily = 'o200k' | 'cl100k' | 'claude' | 'estimate'

export type TokenizerDescriptor = {
  family: TokenizerFamily
  /** Short human-readable name shown next to a model's token count. */
  label: string
  /** False when the count is a heuristic rather than a real tokenizer. */
  exact: boolean
}

/** The subset of a catalog row that determines which tokenizer applies. */
export type TokenizableModel = {
  provider: string
  fullName: string
}

const O200K: TokenizerDescriptor = { family: 'o200k', label: 'o200k_base', exact: true }
const CL100K: TokenizerDescriptor = { family: 'cl100k', label: 'cl100k_base', exact: true }
const CLAUDE: TokenizerDescriptor = { family: 'claude', label: 'Claude', exact: true }
const ESTIMATE: TokenizerDescriptor = { family: 'estimate', label: 'estimate', exact: false }

/** Shown in the breakdown when no model is selected yet. */
export const ESTIMATE_TOKENIZER = ESTIMATE

/**
 * GPT-4o and later OpenAI models share o200k_base: 4o, 4.1, 4.5, 5.x, the
 * o1/o3/o4 reasoning line, and the open-weight gpt-oss models.
 */
const O200K_PATTERN = /gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|chatgpt-4o|gpt-oss|(^|[-_/])o[134]($|[-_.\d])/

/** Older OpenAI models that still use cl100k_base (GPT-3.5, GPT-4, GPT-4 Turbo). */
const CL100K_PATTERN = /gpt-3\.5|gpt-4($|[-_.])|turbo/

/**
 * Claude's tokenizer covers the modern API line (Claude 3 onward — Haiku,
 * Sonnet, Opus, 4.x/7.x). Pre-3.5 models (e.g. claude-2, claude-instant)
 * used a different vocabulary and are not supported, so the name pattern
 * deliberately matches only 3+ or a known series name; anything else falls
 * back to the estimate instead of presenting Claude-2 text as exact.
 */
const CLAUDE_PATTERN = /claude[-_. ]?(?:[3-9]|opus|sonnet|haiku)/

/**
 * Pick the tokenizer family for a catalog row. Provider is the primary signal;
 * the model name is checked too because some catalogs route Claude through
 * other namespaces (e.g. Bedrock) while keeping "claude" in the name.
 *
 * Claude models released since GPT-4o's o200k_base (i.e. everything current)
 * are matched explicitly; a genuinely unknown OpenAI name could predate
 * o200k_base, so it falls back to the estimate rather than presenting an
 * unverified vocabulary as exact. Non-OpenAI/Anthropic models always fall
 * back to the estimate rather than pretending another vendor's vocabulary
 * applies.
 */
export const describeTokenizer = (model: TokenizableModel): TokenizerDescriptor => {
  const provider = model.provider.toLowerCase()
  const name = model.fullName.toLowerCase()

  if (provider === 'anthropic' || provider === 'claude' || name.includes('claude')) {
    return CLAUDE_PATTERN.test(name) ? CLAUDE : ESTIMATE
  }

  if (provider === 'openai' || provider === 'azure') {
    if (O200K_PATTERN.test(name)) return O200K
    if (CL100K_PATTERN.test(name)) return CL100K
    return ESTIMATE
  }

  return ESTIMATE
}

/** Characters per token for the fallback heuristic. */
const CHARS_PER_TOKEN = 4

/**
 * Rough token count used when no real tokenizer is available. Code tokenizes
 * worse than prose (symbols and punctuation split into more pieces), so this
 * can undercount source files by 10–25%.
 */
export const estimateTokens = (text: string): number =>
  text.length === 0 ? 0 : Math.ceil(text.length / CHARS_PER_TOKEN)

/**
 * Wrap an attached file's content the way chat UIs include it in the prompt
 * context. Counting the wrapper too keeps the file's name and framing tokens
 * in the total instead of silently dropping them.
 */
export const serializeAttachment = (name: string, content: string): string =>
  `<file name="${name}">\n${content}\n</file>`

export type TokenCounter = (text: string) => number

const counterPromises = new Map<TokenizerFamily, Promise<TokenCounter>>()

/**
 * Families whose tokenizer chunk failed to load, so their counts silently
 * fell back to the chars ÷ 4 estimate. Queried by the UI to downgrade the
 * "exact" badge those families would otherwise show.
 */
const failedFamilies = new Set<TokenizerFamily>()

/** True when `family`'s exact tokenizer chunk failed to load (estimate never fails). */
export const isTokenizerUnavailable = (family: TokenizerFamily): boolean =>
  failedFamilies.has(family)

const loadCounter = async (family: TokenizerFamily): Promise<TokenCounter> => {
  switch (family) {
    case 'o200k': {
      const { countTokens } = await import('gpt-tokenizer/encoding/o200k_base')
      return (text) => countTokens(text)
    }
    case 'cl100k': {
      const { countTokens } = await import('gpt-tokenizer/encoding/cl100k_base')
      return (text) => countTokens(text)
    }
    case 'claude': {
      const { fromPreTrained } = await import('@lenml/tokenizer-claude')
      const tokenizer = fromPreTrained()
      return (text) => tokenizer.encode(text, { add_special_tokens: false }).length
    }
    case 'estimate':
      return estimateTokens
  }
}

/**
 * Load (and memoize) the counter for a family. A failed load evicts the cached
 * promise so a later attempt can retry instead of replaying the rejection.
 */
export const getTokenCounter = (family: TokenizerFamily): Promise<TokenCounter> => {
  let pending = counterPromises.get(family)
  if (!pending) {
    pending = loadCounter(family).catch((error: unknown) => {
      counterPromises.delete(family)
      throw error
    })
    counterPromises.set(family, pending)
  }
  return pending
}

/**
 * Count tokens with the requested family, falling back to the chars ÷ 4
 * estimate if the tokenizer chunk cannot be loaded. Never throws, so one broken
 * chunk cannot blank the results table.
 */
export const countTokensForFamily = async (
  text: string,
  family: TokenizerFamily,
): Promise<number> => {
  if (text.length === 0) return 0
  try {
    const counter = await getTokenCounter(family)
    failedFamilies.delete(family)
    return counter(text)
  } catch {
    failedFamilies.add(family)
    return estimateTokens(text)
  }
}

/** Input cost in the active currency: tokens × price per 1M tokens. */
export const costForTokens = (tokens: number, pricePerMillion: number): number =>
  (tokens / 1_000_000) * pricePerMillion

/** Exact token count with thousands separators (unlike formatTokenCount, no scaling). */
export const formatExactTokens = (tokens: number): string =>
  Math.max(0, Math.round(tokens)).toLocaleString('en-US')

/**
 * Format a per-prompt input cost. Prices are per million tokens, so a normal
 * prompt costs fractions of a cent; the currency's default 2-decimal display
 * would round it to `$0.00` and hide the difference between models. Show up to
 * 6 decimals for sub-cent amounts, and at least the currency's normal precision
 * for larger ones.
 */
export const formatTokenCost = (value: number, currency: Currency): string => {
  if (!Number.isFinite(value) || value < 0) return '—'
  if (value === 0) return formatMoney(0, currency)
  const config = currencyConfig(currency)
  let digits = Math.max(2, config.maxDecimals)
  if (value < 0.01) digits = Math.max(6, config.maxDecimals)
  else if (value < 1) digits = Math.max(4, config.maxDecimals)
  return new Intl.NumberFormat(config.locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: Math.min(config.maxDecimals, digits),
    maximumFractionDigits: digits,
  }).format(value)
}
