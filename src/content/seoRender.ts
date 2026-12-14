/**
 * String builders for everything that has to exist as plain text or markup
 * outside React: the pre-hydration HTML shell injected into `index.html`, the
 * JSON-LD graph, `robots.txt`, `sitemap.xml`, and `llms.txt`.
 *
 * Kept free of Vite, Node, and React imports so `seoPlugin.ts` can call it
 * during the build, `src/components/SeoContent` can reuse the shared formatters,
 * and `src/tests/seo.test.ts` can exercise it without a bundler.
 */
import type { SeoFaq, SeoPageContent, SeoSection } from './seoContent.ts'
import { absoluteUrl, site } from '../config/site.ts'
import { DEFAULT_USAGE_MIX } from '../lib/pricing.ts'

/** HTML-escape a value about to be interpolated into markup or an attribute. */
export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })

/**
 * Human form of `lastReviewed` (ISO `YYYY-MM-DD`). Rendered next to the copy and
 * as `dateModified`, so the visible and structured dates are the same string of
 * origin — Google's guidance on byline dates asks for exactly that.
 */
const reviewedDateFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export const formatReviewedDate = (isoDate: string): string =>
  reviewedDateFormat.format(new Date(`${isoDate}T00:00:00Z`))

/** `<time datetime>` plus the readable date, shared by both renderers. */
export const reviewedTimeTag = (isoDate: string): string =>
  `<time datetime="${escapeHtml(isoDate)}">${escapeHtml(formatReviewedDate(isoDate))}</time>`

/** Anchor of the FAQ block, referenced by the JSON-LD `@id` and the page links. */
export const FAQ_SECTION_ID = 'faq'

/**
 * Duplicate ids would break the `#faq` anchor and make the JSON-LD `@id`
 * ambiguous, so a collision fails the build instead of shipping.
 */
const assertUniqueAnchors = (content: SeoPageContent): void => {
  const ids = [...content.sections.map((section) => section.id), FAQ_SECTION_ID]
  const duplicates = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))]
  if (duplicates.length > 0) {
    throw new Error(`seoContent has duplicate section id(s): ${duplicates.join(', ')}`)
  }
}

const renderSection = (section: SeoSection): string => {
  const paragraphs = section.paragraphs
    .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
    .join('\n')
  const list = section.list
    ? `<${section.list.ordered ? 'ol' : 'ul'}>${section.list.items
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join('')}</${section.list.ordered ? 'ol' : 'ul'}>`
    : ''
  return `<section id="${escapeHtml(section.id)}">
  <h2>${escapeHtml(section.heading)}</h2>
  ${paragraphs}
  ${list}
</section>`
}

const renderFaq = (faq: SeoFaq, index: number): string =>
  `<div class="seo-shell-faq">
  <h3 id="faq-${index + 1}">${escapeHtml(faq.question)}</h3>
  <p>${escapeHtml(faq.answer)}</p>
</div>`

/**
 * Crawler-readable body for `<div id="root">`, written into `index.html` at
 * build time.
 *
 * React's `createRoot().render()` clears the container, so this markup is what a
 * client that does not run JavaScript receives, and it disappears the moment the
 * app mounts. It is deliberately the same copy the mounted app renders below the
 * calculator (both read `seoContent`), so there is no cloaked variant: a crawler
 * and a visitor see one set of words.
 */
export const renderStaticShell = (content: SeoPageContent): string => {
  assertUniqueAnchors(content)
  return `<div class="seo-shell">
  <header class="seo-shell-intro">
    <h1>${escapeHtml(content.h1)}</h1>
    <p>${escapeHtml(content.lede)}</p>
    <p class="seo-shell-note">This calculator needs JavaScript. The explanation and answers below do not.</p>
  </header>
  <main>
${content.sections.map(renderSection).join('\n')}
<section id="${FAQ_SECTION_ID}">
  <h2>${escapeHtml(content.faqHeading)}</h2>
${content.faqs.map(renderFaq).join('\n')}
</section>
<footer class="seo-shell-foot">
  <p>Copy reviewed ${reviewedTimeTag(content.lastReviewed)}. ${escapeHtml(content.footer.reviewNote)} — <a href="${escapeHtml(site.issues)}">${escapeHtml(content.footer.reportLabel)}</a>.</p>
  <p>${escapeHtml(content.footer.authorNote)}. Source on <a href="${escapeHtml(site.repo)}">${escapeHtml(content.footer.sourceLabel)}</a>.</p>
</footer>
  </main>
</div>`
}

/**
 * JSON-LD graph: one `WebApplication` node (what the page is, that it is free,
 * and the feature list) plus an `FAQPage` node built from the same Q&A the page
 * shows.
 *
 * Serialised with `<` escaped so a `</script>` sequence inside copy can never
 * break out of the tag.
 */
export const renderStructuredData = (content: SeoPageContent): string => {
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${absoluteUrl()}#app`,
        name: site.name,
        url: absoluteUrl(),
        description: content.description,
        applicationCategory: 'UtilitiesApplication',
        applicationSubCategory: 'AI token cost calculator',
        operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        inLanguage: site.language,
        image: absoluteUrl(site.image),
        featureList: content.features,
        dateModified: content.lastReviewed,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        author: {
          '@type': 'Person',
          name: site.author.name,
          url: site.author.url,
        },
      },
      {
        '@type': 'FAQPage',
        '@id': `${absoluteUrl()}#faq`,
        inLanguage: site.language,
        isPartOf: { '@id': `${absoluteUrl()}#app` },
        mainEntity: content.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: { '@type': 'Answer', text: faq.answer },
        })),
      },
    ],
  }
  const json = JSON.stringify(graph, null, 2).replace(/</g, '\\u003c')
  return `<script type="application/ld+json">\n${json}\n</script>`
}

/**
 * Codemod-free head: every page-level tag comes from `seoContent`/`site`, so
 * the title a search result shows, the description it quotes, the canonical URL,
 * the social card, and the JSON-LD all share one origin. `index.html` keeps only
 * the markers this replaces.
 */
export const renderHeadTags = (content: SeoPageContent): string => {
  const url = escapeHtml(absoluteUrl())
  const image = escapeHtml(absoluteUrl(site.image))
  return `<title>${escapeHtml(content.title)}</title>
<meta name="description" content="${escapeHtml(content.description)}" />
<link rel="canonical" href="${url}" />
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="${escapeHtml(site.name)}" />
<meta property="og:title" content="${escapeHtml(content.title)}" />
<meta property="og:description" content="${escapeHtml(content.description)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${image}" />
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="${site.imageWidth}" />
<meta property="og:image:height" content="${site.imageHeight}" />
<meta property="og:image:alt" content="${escapeHtml(site.imageAlt)}" />
<meta property="og:locale" content="${escapeHtml(site.locale)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:site" content="${escapeHtml(site.twitter)}" />
<meta name="twitter:title" content="${escapeHtml(content.title)}" />
<meta name="twitter:description" content="${escapeHtml(content.description)}" />
<meta name="twitter:image" content="${image}" />
<meta name="twitter:image:alt" content="${escapeHtml(site.imageAlt)}" />
${renderStructuredData(content)}`
}

/**
 * robots.txt: one wildcard group that allows everything.
 *
 * A single `User-agent: *` rule keeps assistive and agent crawlers working —
 * an allowlist of names silently excludes every agent that runs its own
 * crawler. The commented groups below are the opt-outs to uncomment if training
 * access (as opposed to search/citation access) should ever be withdrawn.
 */
export const renderRobotsTxt = (): string => `# ${site.name} — ${absoluteUrl()}
# Everything here is public and free to index and cite.
User-agent: *
Allow: /

# Opt out of model training while staying citable by AI search. Uncomment a
# group to block that crawler; search and user-triggered retrieval crawlers
# (OAI-SearchBot, PerplexityBot, Claude-SearchBot, ChatGPT-User, …) stay
# allowed either way, because they determine whether this page can be quoted.
#User-agent: GPTBot
#Disallow: /
#User-agent: ClaudeBot
#Disallow: /
#User-agent: Google-Extended
#Disallow: /

Sitemap: ${absoluteUrl('sitemap.xml')}
`

/**
 * sitemap.xml for the single public route.
 *
 * No `lastmod`: the value would have to be the deploy date, which changes on
 * cosmetic builds and teaches crawlers to distrust the field. Add one only when
 * it can be derived from a real content change.
 */
export const renderSitemapXml = (): string => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${escapeHtml(absoluteUrl())}</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>
`

/**
 * llms.txt (https://llmstxt.org): a short, link-first brief for assistants that
 * would otherwise have to execute the app to learn what it does.
 */
export const renderLlmsTxt = (content: SeoPageContent): string => `# ${site.name}

> ${content.summary}

Canonical URL: ${absoluteUrl()}
Last copy review: ${content.lastReviewed}

## What it answers

- How many tokens a budget buys on a given AI model, in IDR or USD.
- What input, output, and cache-read rates cost per 1M tokens.
- How a blended workload (cache read / input / output shares) changes coverage.

## What it is not

- Not a provider's official price list. Rates are collected by hand from provider
  documentation and can lag an announcement; verify before committing budget.
- Standard pay-as-you-go list prices only: no free tiers, batch discounts,
  cache-write premiums, fine-tuning rates, per-request fees, or taxes.

## Pages

- [${site.name}](${absoluteUrl()}): the calculator, its method, and an FAQ.
- [Sitemap](${absoluteUrl('sitemap.xml')})

## Data notes

- Prices are US cents per 1M tokens across three rates: input, output, and cache
  read. A row without a cache rate means cache reads are not billed separately.
- The default usage blend is ${DEFAULT_USAGE_MIX.cache}% cache read,
  ${DEFAULT_USAGE_MIX.input}% input, ${DEFAULT_USAGE_MIX.output}% output.
- Prices and FX rates are fetched from the app's catalog at load; there is no
  public bulk export to cite yet.
- Outdated prices can be reported at ${site.issues}
`

/** Markers `index.html` carries for the two injected fragments. */
export const SEO_HEAD_MARKER = '<!--seo:head-->'
export const SEO_SHELL_MARKER = '<!--seo:static-shell-->'

export type GeneratedFile = { body: string; mime: string }

/**
 * The crawler-facing files the build (and the dev server) serves from the site
 * root. Rendered from `site`/`seoContent` so the published host can never
 * disagree with the canonical URL in the head.
 */
export const renderCrawlerFiles = (content: SeoPageContent): Record<string, GeneratedFile> => ({
  'robots.txt': { body: renderRobotsTxt(), mime: 'text/plain; charset=utf-8' },
  'sitemap.xml': { body: renderSitemapXml(), mime: 'application/xml; charset=utf-8' },
  'llms.txt': { body: renderLlmsTxt(content), mime: 'text/plain; charset=utf-8' },
})

/**
 * Fills the two markers in `index.html` with the head tags and the static shell.
 *
 * Throws when a marker is gone: failing the build beats shipping a page whose
 * crawler-visible content silently vanished in a refactor.
 */
export const injectSeoFragments = (html: string, content: SeoPageContent): string => {
  const missing = [SEO_HEAD_MARKER, SEO_SHELL_MARKER].filter((marker) => !html.includes(marker))
  if (missing.length > 0) {
    throw new Error(`index.html is missing SEO marker(s): ${missing.join(', ')}`)
  }
  // Replacer functions, never replacement strings: `String.replace` would read
  // `$$`, `$&`, `` $` `` and `$'` inside the rendered HTML as substitution
  // patterns, and the copy is full of dollar amounts.
  return html
    .replace(SEO_HEAD_MARKER, () => renderHeadTags(content))
    .replace(SEO_SHELL_MARKER, () => renderStaticShell(content))
}
