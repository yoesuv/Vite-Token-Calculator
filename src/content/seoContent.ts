/**
 * Page copy that exists for search and answer engines as much as for people.
 *
 * This module is the single source for the page's title/description, the
 * explanatory sections and FAQ rendered under the calculator
 * (`src/components/SeoContent`), and the JSON-LD + crawler-readable HTML shell
 * the build injects into `index.html` (`seoPlugin.ts`). One source means
 * the visible text, the structured data, and the pre-hydration HTML can never
 * disagree — the mismatch Google's structured-data policy penalises.
 *
 * Writing rules for anything added here:
 * - Lead with the direct answer; a 40–60 word block that survives being quoted
 *   on its own.
 * - Keep claims checkable against this repo (`src/lib/pricing.ts`,
 *   `src/lib/modelCatalog.ts`). No invented statistics.
 * - Update `lastReviewed` only when the copy itself changes — it feeds both the
 *   visible date and `dateModified` in the JSON-LD.
 *
 * Explicit `.ts` extensions: this module is also imported by the build-time
 * plugin (`seoPlugin.ts` → `seoRender.ts`), which is type-checked under
 * `tsconfig.node.json` (NodeNext, where extensionless specifiers do not resolve).
 */
import { MAX_SELECTED } from '../lib/modelCatalog.ts'
import { DEFAULT_USAGE_MIX } from '../lib/pricing.ts'

export type SeoListItem = { ordered?: boolean; items: string[] }

export type SeoSection = {
  /** Anchor id; also the `#fragment` used by the static shell links. */
  id: string
  heading: string
  paragraphs: string[]
  list?: SeoListItem
}

export type SeoFaq = { question: string; answer: string }

/** Shape of the page-level copy both renderers consume. */
export type SeoPageContent = {
  title: string
  description: string
  h1: string
  lede: string
  summary: string
  lastReviewed: string
  features: string[]
  sections: SeoSection[]
  faqHeading: string
  faqs: SeoFaq[]
  /** Footer wording, shared with the pre-hydration shell so the two cannot drift. */
  footer: {
    authorNote: string
    reviewNote: string
    reportLabel: string
    sourceLabel: string
  }
}

/**
 * The three-rate blend, named once. `DEFAULT_USAGE_MIX` is what the calculator
 * actually applies (`src/lib/pricing.ts`), so the prose cannot describe a mix the
 * app no longer uses.
 */
const blend = DEFAULT_USAGE_MIX

export const seoContent: SeoPageContent = {
  /**
   * `Token Calculator` is the brand and the head term; the second half carries
   * the "what it does" phrase. Keep under ~60 characters so it is not truncated
   * in a result snippet.
   */
  title: 'Token Calculator — Compare AI Token Costs per 1M Tokens',
  /** ~155 characters: the sentence a result snippet should quote. */
  description:
    'See how many AI tokens your budget buys. Compare input, output, and cache-read prices per 1M tokens across models in IDR or USD — free, no signup.',
  h1: 'Token Calculator',
  /** Answer-first lede: the definition block an assistant can lift verbatim. */
  lede:
    'Token Calculator turns a budget into a token count. Enter a balance in rupiah or US dollars and it shows how many tokens each AI model serves at that model’s own input, output, and cache-read prices — no account needed.',
  /** One-line pitch used by llms.txt. */
  summary:
    'A free, no-signup calculator that shows how many AI model tokens a balance buys, using live per-million-token input, output, and cache-read prices in IDR and USD.',
  /** ISO date of the last substantive copy change (drives dateModified). */
  lastReviewed: '2026-12-14',
  /** Published only in the JSON-LD `featureList`; not rendered as visible copy. */
  features: [
    `Compare up to ${MAX_SELECTED} AI models side by side`,
    'Prices per 1M input, output, and cache-read tokens',
    'Adjustable cache-read, input, and output usage mix',
    'Coverage estimate per model for an entered budget',
    'Rupiah (IDR) and US dollar (USD) with live exchange rates',
    'Inline price editing and light/dark theme, no account required',
  ],
  sections: [
    {
      id: 'what-a-token-costs',
      heading: 'What a token costs',
      paragraphs: [
        'A token is the unit of text an AI model reads, writes, and bills for. In English it works out to roughly four characters, or about three-quarters of a word, so 1,000 tokens is close to 750 words. Code and non-Latin scripts usually need more tokens for the same visible text, which is why a cost estimate starts with a token count rather than a word count.',
        'Providers publish prices per million tokens in three separate rates: input (the text you send), output (the text the model generates), and cache read (re-serving a prompt prefix the provider has already stored). Output is almost always the most expensive of the three, so a model that wins on input price does not automatically win on a real workload.',
        `A useful estimate therefore prices a mix, not a single rate. Token Calculator blends the three rates at the shares you set — ${blend.cache}% cache read, ${blend.input}% input, and ${blend.output}% output by default — then divides your balance by that blended price.`,
      ],
    },
    {
      id: 'how-the-estimate-works',
      heading: 'How the estimate works',
      paragraphs: [
        'Your balance is converted to US dollars at the exchange rate the model catalog publishes for your currency, then divided by each model’s blended price per million tokens. The result is how many tokens that model can serve before the balance runs out, at the usage mix you chose.',
        'Each selected model also gets a relative usage bar: it compares that slot’s token count with the best slot in the row, so a model that buys twice as many tokens as another draws a bar twice as long.',
      ],
      list: {
        ordered: true,
        items: [
          'Enter your balance in rupiah or US dollars. The placeholder is about one US dollar at the live rate.',
          `Select up to ${MAX_SELECTED} models from the catalog to compare.`,
          'Open the usage composition dialog to set the cache-read, input, and output shares of your workload.',
          'Read the coverage figure per model: how many tokens your balance buys at that blend.',
        ],
      },
    },
    {
      id: 'what-is-not-covered',
      heading: 'What the estimate leaves out',
      paragraphs: [
        'Prices are standard pay-as-you-go list rates. The estimate does not model free tiers, batch or priority-processing discounts, cache-write premiums, fine-tuning, embedding or image and audio token pricing, per-request fees, or taxes.',
        'The catalog is maintained by hand from provider documentation, so a rate can lag a provider’s own announcement. Every price row has an inline edit control if you know a newer number; edits live in the browser session only and are never sent anywhere.',
        'Coverage assumes one steady blend for the whole balance. If you mix workloads — a chatty agent with a large cached system prompt, say, plus a one-shot document summarizer — price them separately; the cheaper model can differ.',
      ],
    },
  ],
  faqHeading: 'Frequently asked questions',
  faqs: [
    {
      question: 'What is a token in an AI model?',
      answer:
        'A token is the smallest chunk of text a model processes: a word, part of a word, punctuation, or a byte-level fragment. Models price and limit usage in tokens rather than characters or words, which is why every cost estimate starts by counting tokens.',
    },
    {
      question: 'How many tokens is 1,000 words?',
      answer:
        'Roughly 1,300 tokens of plain English, using the common rule of about 0.75 words per token (about four characters per token). Code, JSON, and non-Latin scripts usually need more tokens for the same visible length, and every provider tokenizes differently.',
    },
    {
      question: 'How much does 1 million tokens cost?',
      answer:
        'It depends on the model and on which rate you use. At $0.15 per million input tokens, 1M tokens costs $0.15; at $15 per million it costs $15. Output and cache-read tokens carry their own rates, so compare all three for the model you plan to use.',
    },
    {
      question: 'Why does output cost more than input?',
      answer:
        'Generated tokens are produced one at a time, each needing a forward pass over a growing context, while input tokens can be processed in parallel. Providers pass that difference on: output rates are typically several times the input rate for the same model.',
    },
    {
      question: 'What is a cache read price?',
      answer:
        'When a prompt prefix is reused, providers can keep the processed context and re-serve it instead of recomputing it, billing those tokens at a lower cache-read rate. Cache-write premiums are not modelled here, because the catalog does not publish them.',
    },
    {
      question: 'How many tokens can I buy for $1?',
      answer:
        'At $0.15 per million input tokens, $1 buys about 6.7 million tokens; at $15 per million it buys about 67,000. Set the balance to $1 and the default mix in the calculator to see the figure for every model you select, cache and output rates included.',
    },
    {
      question: 'Which AI models can I compare?',
      answer:
        `Every model the app’s catalog publishes. Select up to ${MAX_SELECTED} at a time and their coverage figures sit side by side. The catalog is updated as providers change their price lists, so a newly listed model appears without a new app release.`,
    },
    {
      question: 'Is the calculator free?',
      answer:
        'Yes. It runs in the browser, needs no account or API key, and has no usage limit. The only things it fetches are the public model catalog and the exchange rates the catalog publishes.',
    },
    {
      question: 'Are the prices live?',
      answer:
        'Prices and exchange rates come from the app’s catalog, which is re-fetched on every page load. The catalog is compiled by hand from provider documentation, so a very recent change can be missing — confirm any figure against the provider’s official price list before committing budget.',
    },
    {
      question: 'Does the calculator store my balance or price edits?',
      answer:
        'No. The balance and any inline price edits stay in memory for the current tab. localStorage holds only what the app can safely restore: the currency, the light/dark theme, and the last exchange-rate table. Firebase Analytics records aggregate page-view events; your balance is never sent anywhere.',
    },
    {
      question: 'Which currencies are supported?',
      answer:
        'Rupiah (IDR) and US dollar (USD). Prices are converted with the exchange rate the catalog publishes, falling back to a fixed per-USD figure for each currency while no live rate is available.',
    },
  ],
  footer: {
    authorNote: 'Written and maintained by yoesuv',
    reviewNote: 'Prices are collected manually and can lag a provider change',
    reportLabel: 'report an outdated price',
    sourceLabel: 'GitHub',
  },
}
