import { describe, expect, it } from 'vitest'
import { absoluteUrl, site } from '../config/site'
import { seoContent } from '../content/seoContent'
import { DEFAULT_USAGE_MIX } from '../lib/pricing'
import {
  FAQ_SECTION_ID,
  escapeHtml,
  formatReviewedDate,
  injectSeoFragments,
  renderCrawlerFiles,
  renderHeadTags,
  renderLlmsTxt,
  renderRobotsTxt,
  renderSitemapXml,
  renderStaticShell,
  renderStructuredData,
  SEO_HEAD_MARKER,
  SEO_SHELL_MARKER,
} from '../content/seoRender'

/**
 * The SEO layer is generated, not hand-written, so these tests are the only
 * thing standing between a refactor and a silently broken `<head>`, an invalid
 * JSON-LD graph, or a sitemap pointing at the wrong host.
 */

const jsonLd = (): { '@graph': Record<string, unknown>[] } => {
  const html = renderStructuredData(seoContent)
  const json = html
    .replace(/^<script type="application\/ld\+json">/, '')
    .replace(/<\/script>$/, '')
    .trim()
  return JSON.parse(json) as { '@graph': Record<string, unknown>[] }
}

describe('site config', () => {
  it('publishes an absolute https origin with no trailing slash', () => {
    expect(site.url).toMatch(/^https:\/\/[^/]+$/)
    expect(site.image.startsWith('/')).toBe(true)
  })

  it('joins paths without doubling slashes', () => {
    expect(absoluteUrl()).toBe(`${site.url}/`)
    expect(absoluteUrl('/sitemap.xml')).toBe(`${site.url}/sitemap.xml`)
    expect(absoluteUrl('sitemap.xml')).toBe(`${site.url}/sitemap.xml`)
  })

  it('describes the social image once, where the crawlers read it', () => {
    // OG width/height have to match the committed PNG, so they live in site.ts
    // next to the path instead of being restated in the markup.
    expect(site.imageWidth).toBeGreaterThan(0)
    expect(site.imageHeight).toBeGreaterThan(0)
    expect(site.repo).toMatch(/^https:\/\/github\.com\/[^/]+\/[^/]+$/)
  })
})

describe('escapeHtml', () => {
  it('escapes markup-significant characters', () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    )
  })
})

describe('renderHeadTags', () => {
  const head = renderHeadTags(seoContent)

  it('sets a title, description, and self-referencing canonical', () => {
    expect(head).toContain(`<title>${seoContent.title}</title>`)
    expect(head).toContain(`<meta name="description" content="${seoContent.description}" />`)
    expect(head).toContain(`<link rel="canonical" href="${site.url}/" />`)
  })

  it('keeps the snippet-length limits Google truncates at', () => {
    expect(seoContent.title.length).toBeLessThanOrEqual(60)
    expect(seoContent.description.length).toBeGreaterThanOrEqual(120)
    expect(seoContent.description.length).toBeLessThanOrEqual(160)
  })

  it('carries a complete social card built on absolute URLs', () => {
    for (const property of ['og:title', 'og:description', 'og:url', 'og:image']) {
      expect(head).toContain(`property="${property}"`)
    }
    expect(head).toContain(`content="${site.url}/og-image.png"`)
    expect(head).toContain(`content="${site.imageWidth}"`)
    expect(head).toContain(`content="${site.imageHeight}"`)
    expect(head).toContain('name="twitter:card" content="summary_large_image"')
  })

  it('allows indexing with large image previews and full snippets', () => {
    expect(head).toContain('name="robots" content="index, follow, max-image-preview:large, max-snippet:-1"')
  })

  it('embeds exactly one JSON-LD graph', () => {
    expect(head.match(/application\/ld\+json/g)).toHaveLength(1)
  })
})

describe('renderStructuredData', () => {
  it('describes the app as a free web application', () => {
    const app = jsonLd()['@graph'][0]
    expect(app['@type']).toBe('WebApplication')
    expect(app.url).toBe(`${site.url}/`)
    expect(app.isAccessibleForFree).toBe(true)
    expect(app.dateModified).toBe(seoContent.lastReviewed)
    expect(app.featureList).toEqual(seoContent.features)
    expect((app.offers as { price: string }).price).toBe('0')
    expect((app.author as { url: string }).url).toBe(site.author.url)
  })

  it('mirrors every FAQ the page shows, in order', () => {
    const faq = jsonLd()['@graph'][1]
    const questions = (faq.mainEntity as { name: string }[]).map((q) => q.name)
    expect(questions).toEqual(seoContent.faqs.map((item) => item.question))
    const first = (faq.mainEntity as { acceptedAnswer: { text: string } }[])[0]
    expect(first.acceptedAnswer.text).toBe(seoContent.faqs[0].answer)
  })

  it('cannot break out of its script tag', () => {
    const html = renderStructuredData({
      ...seoContent,
      description: 'oops </script><script>alert(1)</script>',
    })
    expect(html.includes('</script><script>')).toBe(false)
    expect(html.endsWith('</script>')).toBe(true)
  })
})

describe('renderStaticShell', () => {
  const shell = renderStaticShell(seoContent)

  it('renders the h1 and every section the app shows', () => {
    expect(shell).toContain(`<h1>${seoContent.h1}</h1>`)
    for (const section of seoContent.sections) {
      expect(shell).toContain(`id="${section.id}"`)
      expect(shell).toContain(`<h2>${section.heading}</h2>`)
    }
    expect(shell).toContain(`id="${FAQ_SECTION_ID}"`)
  })

  it('takes the FAQ heading and footer copy from the shared content module', () => {
    // Both renderers read these strings, so a wording edit cannot leave the
    // crawler-visible copy describing something else than the app.
    expect(shell).toContain(`<h2>${escapeHtml(seoContent.faqHeading)}</h2>`)
    expect(shell).toContain(escapeHtml(seoContent.footer.reviewNote))
    expect(shell).toContain(escapeHtml(seoContent.footer.reportLabel))
    expect(shell).toContain(escapeHtml(seoContent.footer.sourceLabel))
  })

  it('links the source repository, not the author profile', () => {
    expect(shell).toContain(`href="${site.repo}"`)
    expect(shell).not.toContain(`href="${site.author.url}"`)
  })

  it('credits the maintainer without linking the profile', () => {
    // E-E-A-T attribution has to survive into the no-JavaScript shell too.
    expect(shell).toContain(escapeHtml(seoContent.footer.authorNote))
  })

  it('includes each answer as crawlable text, not just headings', () => {
    for (const faq of seoContent.faqs) {
      expect(shell).toContain(escapeHtml(faq.answer))
    }
  })

  it('states that the calculator itself needs JavaScript', () => {
    expect(shell).toContain('needs JavaScript')
  })

  it('shows the review date in machine- and human-readable form', () => {
    expect(shell).toContain(`datetime="${seoContent.lastReviewed}"`)
    expect(shell).toContain(formatReviewedDate(seoContent.lastReviewed))
  })
})

describe('crawler files', () => {
  it('maps each generated file to a body and a mime type', () => {
    const files = renderCrawlerFiles(seoContent)
    expect(Object.keys(files).sort()).toEqual(['llms.txt', 'robots.txt', 'sitemap.xml'])
    expect(files['robots.txt'].mime).toContain('text/plain')
    expect(files['llms.txt'].mime).toContain('text/plain')
    expect(files['sitemap.xml'].mime).toContain('application/xml')
    expect(files['llms.txt'].body).toBe(renderLlmsTxt(seoContent))
  })

  it('robots.txt allows every crawler and points at the sitemap', () => {
    const robots = renderRobotsTxt()
    expect(robots).toContain('User-agent: *\nAllow: /')
    expect(robots).toContain(`Sitemap: ${site.url}/sitemap.xml`)
    expect(robots).not.toMatch(/^Disallow: \/\s*$/m)
  })

  it('sitemap.xml lists the single canonical URL', () => {
    const sitemap = renderSitemapXml()
    expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(sitemap).toContain('<loc>' + site.url + '/</loc>')
    // One route only: more <url> entries would need more routes.
    expect(sitemap.match(/<url>/g)).toHaveLength(1)
  })

  it('llms.txt opens with one H1 and the summary as a blockquote', () => {
    const llms = renderLlmsTxt(seoContent)
    const lines = llms.split('\n')
    expect(lines[0]).toBe(`# ${site.name}`)
    expect(lines[1]).toBe('')
    expect(lines[2]).toBe(`> ${seoContent.summary}`)
    expect(llms.match(/^# /gm)).toHaveLength(1)
    expect(llms).toContain(`${site.url}/sitemap.xml`)
  })

  it('llms.txt states the blend the calculator actually applies', () => {
    // Derived from DEFAULT_USAGE_MIX: a change to the real default must not
    // leave the published brief describing the old one.
    const llms = renderLlmsTxt(seoContent)
    expect(llms).toContain(`${DEFAULT_USAGE_MIX.cache}% cache read`)
    expect(llms).toContain(`${DEFAULT_USAGE_MIX.input}% input`)
    expect(llms).toContain(`${DEFAULT_USAGE_MIX.output}% output`)
  })
})

describe('injectSeoFragments', () => {
  const template = `<head>${SEO_HEAD_MARKER}</head><div id="root">${SEO_SHELL_MARKER}</div>`

  it('replaces both markers exactly once', () => {
    const html = injectSeoFragments(template, seoContent)
    expect(html).not.toContain(SEO_HEAD_MARKER)
    expect(html).not.toContain(SEO_SHELL_MARKER)
    expect(html).toContain(`<title>${escapeHtml(seoContent.title)}</title>`)
    expect(html).toContain(`<h1>${escapeHtml(seoContent.h1)}</h1>`)
  })

  it('inserts dollar amounts verbatim (`$$`, `$&` are not substitutions)', () => {
    const tricky = {
      ...seoContent,
      lede: "Rates sit at $0.15 and $15; $$ doubling, $& matched, $` prefix and $' suffix.",
    }
    const html = injectSeoFragments(template, tricky)
    // As a replacement *string* these would collapse to `$`, the marker, and the
    // surrounding text — the copy is full of dollar amounts, so it must not.
    expect(html).toContain(escapeHtml(tricky.lede))
  })

  it('fails loudly when a marker is missing', () => {
    expect(() => injectSeoFragments('<div id="root"></div>', seoContent)).toThrow(
      /missing SEO marker/,
    )
  })
})

describe('content quality guardrails', () => {
  it('uses unique anchors', () => {
    const ids = [...seoContent.sections.map((s) => s.id), FAQ_SECTION_ID]
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('refuses to render when a section collides with the FAQ anchor', () => {
    const colliding = {
      ...seoContent,
      sections: [{ ...seoContent.sections[0], id: FAQ_SECTION_ID }],
    }
    expect(() => renderStaticShell(colliding)).toThrow(/duplicate section id/)
  })

  it('keeps every FAQ answer short enough to be quoted on its own', () => {
    for (const faq of seoContent.faqs) {
      const words = faq.answer.split(/\s+/).length
      expect(words, faq.question).toBeLessThanOrEqual(60)
      expect(faq.question.endsWith('?'), faq.question).toBe(true)
    }
  })

  it('renders each answer-first paragraph as a self-contained block', () => {
    for (const section of seoContent.sections) {
      for (const paragraph of section.paragraphs) {
        expect(paragraph.split(/\s+/).length).toBeGreaterThan(12)
      }
    }
  })

  it('dates the copy with a real ISO date in the past', () => {
    expect(seoContent.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(Date.parse(seoContent.lastReviewed))).toBe(false)
    expect(Date.parse(seoContent.lastReviewed)).toBeLessThanOrEqual(Date.now())
  })
})
