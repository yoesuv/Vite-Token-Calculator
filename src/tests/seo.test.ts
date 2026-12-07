import { describe, expect, it } from 'vitest'
import { absoluteUrl, site } from '../config/site'
import { seoContent } from '../content/seoContent'
import {
  escapeHtml,
  formatReviewedDate,
  renderHeadTags,
  renderLlmsTxt,
  renderRobotsTxt,
  renderSitemapXml,
  renderStaticShell,
  renderStructuredData,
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
    expect(head).toContain('content="1200"')
    expect(head).toContain('content="630"')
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
    expect(shell).toContain('id="faq"')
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
})

describe('content quality guardrails', () => {
  it('uses unique anchors', () => {
    const ids = [...seoContent.sections.map((s) => s.id), 'faq']
    expect(new Set(ids).size).toBe(ids.length)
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
