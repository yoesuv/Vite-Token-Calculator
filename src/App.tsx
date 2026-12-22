import { useCallback, useEffect, useState } from 'react'
import { Box, ChakraProvider, Theme } from '@chakra-ui/react'
import AppHeader from './components/AppHeader/AppHeader'
import { ModelBalanceSection } from './components/ModelBalanceSection/ModelBalanceSection'
import { ModelPickerSection } from './components/ModelPickerSection/ModelPickerSection'
import { PromptTokenSection } from './components/PromptTokenSection/PromptTokenSection'
import { SeoContent } from './components/SeoContent/SeoContent'
import { ModelSelectionProvider } from './lib/ModelSelectionProvider'
import { PromptDraftProvider } from './lib/PromptDraftProvider'
import { useModelSelection } from './lib/useModelSelection'
import {
  convertBalance,
  CURRENCY_LIST,
  defaultBalanceFor,
  makeFx,
  type Currency,
  type ExchangeRates,
  type Fx,
} from './lib/pricing'
import { system } from './theme'
import { useColorMode } from './lib/useColorMode'
import { useHashRoute } from './lib/useHashRoute'
import './App.css'

/**
 * Resolved display balance. `null` means the untouched placeholder (≈ USD 1 at
 * the active rate); a typed value is held in the currency it was entered in and
 * only converted for display, so the stored amount never accumulates rounding.
 */
const balanceFor = (
  balanceInput: { amount: string; currency: Currency } | null,
  currency: Currency,
  rates: ExchangeRates,
  fx: Fx,
): string => {
  if (balanceInput === null) return defaultBalanceFor(fx)
  if (balanceInput.currency === currency) return balanceInput.amount
  return convertBalance(balanceInput.amount, makeFx(balanceInput.currency, rates), fx)
}

function getInitialCurrency(): Currency {
  try {
    const stored = localStorage.getItem('currency')
    if (stored && (CURRENCY_LIST as string[]).includes(stored)) return stored as Currency
  } catch {
    // Storage may be unavailable in private browsing or restricted environments.
  }
  return 'USD'
}

function App() {
  return (
    <ChakraProvider value={system}>
      <AppShell />
    </ChakraProvider>
  )
}

/** Sits inside the provider so hooks can consume the system. */
function AppShell() {
  // Single source of truth for color mode: the <Theme> wrapper, the <html>
  // sync, and the header toggle all read from this one instance.
  const { colorMode, toggleColorMode } = useColorMode()

  return (
    // Chakra's official color-mode wrapper: renders the `.dark`/`.light`
    // `chakra-theme` class, sets `color-scheme`, and paints bg/fg tokens.
    <Theme appearance={colorMode}>
      {/* One provider feeds both sections: the catalog is fetched once, and the
          picker's selection is what the comparison slots render. <Workspace>
          sits inside it because the FX rate the balances depend on arrives with
          the catalog. */}
      <ModelSelectionProvider>
        <PromptDraftProvider>
          <Workspace colorMode={colorMode} onToggleColorMode={toggleColorMode} />
        </PromptDraftProvider>
      </ModelSelectionProvider>
    </Theme>
  )
}

/**
 * Currency + balance state, and the layout that consumes them.
 *
 * Reads the catalog's rate table, so it must render inside
 * <ModelSelectionProvider>; the header and both sections get one resolved `Fx`
 * so the price lines, the coverage math, and the balance input can never differ
 * about the USD figure behind them.
 */
function Workspace({
  colorMode,
  onToggleColorMode,
}: {
  colorMode: 'light' | 'dark'
  onToggleColorMode: () => void
}) {
  const { rates } = useModelSelection()
  const route = useHashRoute()
  const [currency, setCurrency] = useState<Currency>(getInitialCurrency)
  // `null` = the placeholder the user never touched: the displayed balance is
  // *derived* below from `currency` and the catalog's rates (≈ USD 1), so a rate
  // arriving or a currency switch re-derives it in the same render — no reseed
  // effect, no ref sentinel, no extra pass. Once typed, the amount is stored with
  // the currency it was entered in, so switching is pure display conversion and
  // the original value survives the round trip instead of accumulating the
  // destination currency's rounding on every switch.
  const [balanceInput, setBalanceInput] = useState<
    { amount: string; currency: Currency } | null
  >(null)

  useEffect(() => {
    try { localStorage.setItem('currency', currency) } catch { /* Keep the currency in memory. */ }
  }, [currency])

  const fx = makeFx(currency, rates)

  // Derived display value: the placeholder means "≈ USD 1" at the active rate,
  // and typed values are converted for display only. The stored string is the
  // source of truth; the section parses it internally for coverage math.
  const balance = balanceFor(balanceInput, currency, rates, fx)

  const handleBalanceChange = useCallback(
    (next: string) => {
      setBalanceInput({ amount: next, currency })
    },
    [currency],
  )

  const switchCurrency = (next: Currency) => {
    if (next === currency) return
    // Only the active currency changes. The stored amount (and the currency it
    // was entered in) is left intact, so the derivation above re-converts from
    // the same original each switch instead of feeding the previous round's
    // rounded value back in and compounding the loss. An untouched placeholder
    // re-derives as ≈ USD 1 in `next`.
    setCurrency(next)
  }

  return (
    <>
      <AppHeader
        colorMode={colorMode}
        onToggleColorMode={onToggleColorMode}
        currency={currency}
        onCurrencyChange={switchCurrency}
        route={route}
      />
      <Box as="main" className="page-shell">
        {/* Both tabs stay mounted; the inactive one is merely hidden. The
            balance tab owns transient state that has no other home (search
            query, sort order, usage breakdown mix): conditional rendering
            would unmount it on every tab switch and reset the user's work.
            The token tab's state (prompt text, files) lives in App-level
            hooks, so it survives either way — it gets the same wrapper for
            symmetry. `hidden` keeps both in the layout flow so focus and
            scroll restoration behave like plain tabs. */}
        <div hidden={route !== 'prompt'}>
          <PromptTokenSection fx={fx} />
        </div>
        <div hidden={route !== 'balance'}>
          <ModelBalanceSection fx={fx} balanceAmount={balance} onBalanceChange={handleBalanceChange} />
          <ModelPickerSection fx={fx} />
          {/* Crawler- and reader-facing copy: what a token costs and how the
              estimate is built. Same source as the injected HTML shell and the
              page's FAQ structured data. */}
          <SeoContent />
        </div>
      </Box>
    </>
  )
}

export default App
