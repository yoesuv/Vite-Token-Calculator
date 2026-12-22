import { Box, Button, Heading, HStack, Text } from "@chakra-ui/react";
import {
  CURRENCY_LIST,
  currencyConfig,
  type Currency,
} from "../../lib/pricing";
import type { ColorMode } from "../../lib/useColorMode";
import { ROUTE_HASH, type AppRoute } from "../../lib/useHashRoute";
import { MoonIcon, SunIcon, CalculatorIcon } from "../icons";
import { AboutPopover } from "./AboutPopover";
import "./AppHeader.css";

type AppHeaderProps = {
  colorMode: ColorMode;
  onToggleColorMode: () => void;
  currency: Currency;
  onCurrencyChange: (currency: Currency) => void;
  route: AppRoute;
};

const NAV_LABELS: Record<AppRoute, string> = {
  balance: "Balance",
  prompt: "Prompt tokens",
};

// Built from ROUTE_HASH so a nav href always points at a hash the parser maps
// back to the same route.
const NAV_ITEMS: { route: AppRoute; href: string; label: string }[] = (
  Object.entries(ROUTE_HASH) as [AppRoute, string][]
).map(([route, href]) => ({ route, href, label: NAV_LABELS[route] }));

function AppHeader({
  colorMode,
  onToggleColorMode,
  currency,
  onCurrencyChange,
  route,
}: AppHeaderProps) {
  // colorMode state is owned by AppShell — the hook must only be instantiated
  // once, otherwise components would hold divergent copies of the mode.
  const isDark = colorMode === "dark";

  return (
    <Box as="header" className="app-bar">
      <Box className="app-bar-inner">
        <HStack className="brand-block" align="center">
          <Box className="brand-icon" aria-hidden="true">
            <CalculatorIcon />
          </Box>
          <Box className="brand-copy">
            <Heading as="h1" className="app-title">
              Token Calculator
            </Heading>
            <Text className="app-subtitle">
              See how far your prompt goes across different AI models.
            </Text>
          </Box>
        </HStack>
        <nav className="app-nav" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.route}
              className="app-nav-link"
              href={item.href}
              aria-current={route === item.route ? "page" : undefined}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <HStack className="app-bar-actions" gap="2">
          <select
            className="currency-select"
            aria-label="Select currency"
            value={currency}
            onChange={(event) =>
              onCurrencyChange(event.target.value as Currency)
            }
          >
            {CURRENCY_LIST.map((code) => (
              <option key={code} value={code}>
                {currencyConfig(code).symbol} · {code}
              </option>
            ))}
          </select>
          <Button
            variant="plain"
            className="theme-toggle"
            aria-label={`Switch to ${isDark ? "light" : "dark"} theme`}
            onClick={onToggleColorMode}
          >
            <span className="theme-toggle-icon" aria-hidden="true">
              {isDark ? <SunIcon /> : <MoonIcon />}
            </span>
            {isDark ? "Light" : "Dark"}
          </Button>
          <AboutPopover />
        </HStack>
      </Box>
    </Box>
  );
}

export default AppHeader;
