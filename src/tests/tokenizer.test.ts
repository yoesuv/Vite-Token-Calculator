import { describe, expect, it } from 'vitest'
import {
  costForTokens,
  countTokensForFamily,
  describeTokenizer,
  estimateTokens,
  formatExactTokens,
  formatTokenCost,
  serializeAttachment,
} from '../lib/tokenizer'
import { parseHashRoute } from '../lib/useHashRoute'

describe('describeTokenizer', () => {
  it('maps OpenAI o-series and GPT-4o+ models to o200k', () => {
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/gpt-4o' }).family).toBe('o200k')
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/gpt-5-mini' }).family).toBe('o200k')
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/o3' }).family).toBe('o200k')
  })

  it('maps older OpenAI models to cl100k', () => {
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/gpt-4' }).family).toBe('cl100k')
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/gpt-3.5-turbo' }).family).toBe('cl100k')
  })

  it('maps Claude models to the Claude tokenizer even under other namespaces', () => {
    expect(describeTokenizer({ provider: 'anthropic', fullName: 'anthropic/claude-sonnet-4' }).family).toBe('claude')
    expect(describeTokenizer({ provider: 'bedrock', fullName: 'bedrock/claude-3-5-sonnet' }).family).toBe('claude')
  })

  it('falls back to the estimate for other vendors', () => {
    const result = describeTokenizer({ provider: 'google', fullName: 'google/gemini-2.5-pro' })
    expect(result.family).toBe('estimate')
    expect(result.exact).toBe(false)
  })

  it('falls back to the estimate for legacy OpenAI models instead of guessing', () => {
    // davinci/text-* predate cl100k_base, so they must not borrow it.
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/davinci' }).family).toBe('estimate')
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/text-davinci-003' }).family).toBe('estimate')
    // A name matching none of the known encodings could predate o200k_base.
    expect(describeTokenizer({ provider: 'openai', fullName: 'openai/some-future-model' }).family).toBe('estimate')
  })

  it('falls back to the estimate for Claude models older than the supported line', () => {
    expect(describeTokenizer({ provider: 'anthropic', fullName: 'anthropic/claude-2' }).family).toBe('estimate')
    expect(describeTokenizer({ provider: 'anthropic', fullName: 'anthropic/claude-instant-1.2' }).family).toBe('estimate')
  })
})

describe('estimateTokens and serializeAttachment', () => {
  it('uses ceil(length / 4) and returns 0 for empty text', () => {
    expect(estimateTokens('')).toBe(0)
    expect(estimateTokens('abcd')).toBe(1)
    expect(estimateTokens('abcde')).toBe(2)
  })

  it('wraps file content in a name-tagged frame', () => {
    expect(serializeAttachment('app.ts', 'const x = 1')).toBe(
      '<file name="app.ts">\nconst x = 1\n</file>',
    )
  })
})

describe('real tokenizers', () => {
  it('counts tokens with the OpenAI o200k tokenizer', async () => {
    const count = await countTokensForFamily('Hello world', 'o200k')
    expect(count).toBeGreaterThan(0)
    expect(count).toBeLessThan(10)
  })

  it('counts tokens with the Claude tokenizer', async () => {
    const count = await countTokensForFamily('Hello world', 'claude')
    expect(count).toBeGreaterThan(0)
    expect(count).toBeLessThan(10)
  })

  it('returns 0 for empty input without loading a tokenizer', async () => {
    expect(await countTokensForFamily('', 'o200k')).toBe(0)
  })
})

describe('cost and formatting helpers', () => {
  it('computes input cost per million tokens', () => {
    expect(costForTokens(1000, 2)).toBeCloseTo(0.002)
    expect(costForTokens(0, 2)).toBe(0)
  })

  it('groups exact token counts', () => {
    expect(formatExactTokens(1234567)).toBe('1,234,567')
    expect(formatExactTokens(-5)).toBe('0')
  })

  it('keeps sub-cent costs visible with extra decimals', () => {
    expect(formatTokenCost(0.00042, 'USD')).toBe('$0.00042')
    expect(formatTokenCost(0, 'USD')).toBe('$0.00')
    expect(formatTokenCost(2.5, 'USD')).toBe('$2.50')
  })
})

describe('parseHashRoute', () => {
  it('routes #/prompt variants to prompt', () => {
    expect(parseHashRoute('#/prompt')).toBe('prompt')
    expect(parseHashRoute('#/prompt?x=1')).toBe('prompt')
    expect(parseHashRoute('#prompt')).toBe('prompt')
    expect(parseHashRoute('#/PROMPT/')).toBe('prompt')
  })

  it('routes everything else to balance', () => {
    expect(parseHashRoute('')).toBe('balance')
    expect(parseHashRoute('#/')).toBe('balance')
    expect(parseHashRoute('#/unknown')).toBe('balance')
  })
})
