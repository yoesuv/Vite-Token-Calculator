// Minimal hash router for the app's two pages. Hash routing needs no server
// rewrites (Firebase Hosting serves index.html for every path, but `/prompt`
// would 404 on refresh without a rewrite rule), and keeps the single-route SEO
// shell in index.html untouched.
import { useEffect, useState } from 'react'

export type AppRoute = 'balance' | 'prompt'

/** Canonical hash for each route — the one place the path strings exist. */
export const ROUTE_HASH: Record<AppRoute, string> = {
  balance: '#/',
  prompt: '#/prompt',
}

// Reverse of {@link ROUTE_HASH}: path segment → route, derived so a hash edited
// in one place can never drift from the parser.
const ROUTE_BY_PATH = new Map<string, AppRoute>(
  (Object.entries(ROUTE_HASH) as [AppRoute, string][]).map(([route, hash]) => [
    hash.replace(/^#\/?/, ''),
    route,
  ]),
)

/** `#/prompt`, `#/prompt?x=1`, `#prompt` → 'prompt'; everything else → 'balance'. */
export const parseHashRoute = (hash: string): AppRoute => {
  const path = hash.replace(/^#\/?/, '').split(/[?/]/)[0].toLowerCase()
  return ROUTE_BY_PATH.get(path) ?? 'balance'
}

/** Current route, kept in sync with back/forward navigation and manual hash edits. */
export function useHashRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? 'balance' : parseHashRoute(window.location.hash),
  )

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  return route
}
