/**
 * Build-time SEO layer for a single-route SPA.
 *
 * React renders the calculator on the client, so a crawler that does not execute
 * JavaScript would otherwise receive an empty `<div id="root">`. This plugin
 * closes that gap without pulling in a headless prerenderer:
 *
 * - `transformIndexHtml` injects the head metadata (title, description,
 *   canonical, social tags, JSON-LD) and the static HTML shell into
 *   `index.html` — both built from `src/content/seoContent.ts`, the same copy
 *   the mounted app renders.
 * - `robots.txt`, `sitemap.xml`, and `llms.txt` are generated from
 *   `src/config/site.ts` and emitted as build assets, so the published host can
 *   never drift from the canonical URL in the head.
 *
 * Why not a headless prerender of the whole page: it would need a browser in CI
 * and would fight the app's boot, which fails closed without Firebase config and
 * App Check. The copy that matters for indexing is static, so building it from a
 * module stays deterministic and testable. If the app ever grows routes, the
 * honest upgrade is a real prerender step — not more markers here.
 *
 * The rendering itself lives in `src/content/seoRender.ts`; this file is only the
 * Vite plumbing, and the generated files are served by the dev server too so
 * `npm run dev` previews exactly what production serves.
 */
import type { Plugin } from 'vite'
import { seoContent } from './src/content/seoContent.ts'
import { injectSeoFragments, renderCrawlerFiles } from './src/content/seoRender.ts'

export function seoPlugin(): Plugin {
  // Rendered once per build: the copy is static, so every consumer gets the
  // identical text (and the tests can assert on the same functions).
  const files = renderCrawlerFiles(seoContent)

  return {
    name: 'token-calculator:seo',

    transformIndexHtml: {
      order: 'pre',
      handler: (html) => injectSeoFragments(html, seoContent),
    },

    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? '').split('?')[0].replace(/^\/+/, '')
        // Own properties only: `/constructor` or `/__proto__` would otherwise
        // match an inherited key, and `setHeader(…, undefined)` throws.
        const file = Object.hasOwn(files, path) ? files[path] : undefined
        if (!file) {
          next()
          return
        }
        response.setHeader('Content-Type', file.mime)
        response.setHeader('Cache-Control', 'no-cache')
        response.end(file.body)
      })
    },

    generateBundle() {
      for (const [fileName, file] of Object.entries(files)) {
        this.emitFile({ type: 'asset', fileName, source: file.body })
      }
    },
  }
}
