/**
 * Canonical site identity.
 *
 * Single source of truth for every absolute URL the app publishes: the
 * `<link rel="canonical">` tag, Open Graph/Twitter metadata, JSON-LD,
 * `robots.txt`, `sitemap.xml`, and `llms.txt`. The build derives all of them
 * from this file (see `seoPlugin.ts`), so moving to a custom domain is a
 * one-line change here — no stray hard-coded host in an HTML file or a config.
 *
 * The value must be an absolute `https:` origin with **no trailing slash**;
 * `absoluteUrl` owns the joining — and also strips a trailing slash from the
 * origin, so a pasted `https://example.com/` cannot produce double-slash
 * canonical/OG/sitemap URLs.
 */
export const site = {
  name: 'Token Calculator',
  url: 'https://token-calculator-43db8.web.app',
  /** BCP 47 language of the page copy. */
  language: 'en',
  /** Open Graph locale, which uses an underscore. */
  locale: 'en_US',
  /**
   * Social/OG image, site-relative. The committed PNG is the file social crawlers
   * and JSON-LD point at; `public/og-image.svg` next to it is the editable source,
   * regenerated with
   * `rsvg-convert -w 1200 -h 630 -o public/og-image.png public/og-image.svg`.
   * `imageWidth`/`imageHeight` must match the committed PNG.
   */
  image: '/og-image.png',
  imageWidth: 1200,
  imageHeight: 630,
  author: {
    name: 'yoesuv',
    url: 'https://github.com/yoesuv',
  },
  /** The source repository, linked from the page footer. */
  repo: 'https://github.com/yoesuv/Vite-Token-Calculator',
  /** Short description of the OG image, read aloud by screen readers and agents. */
  imageAlt: 'Token Calculator — see how many AI model tokens your money buys',
  /** X/Twitter handle for card attribution. */
  twitter: '@yoesuv',
  /** Where outdated prices or broken links are reported. */
  issues: 'https://github.com/yoesuv/Vite-Token-Calculator/issues',
} as const

/** Absolute URL for a site-relative path; `''` (or `/`) is the home page. */
export const absoluteUrl = (path = ''): string =>
  `${site.url.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
