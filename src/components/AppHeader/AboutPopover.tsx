import { Portal, Popover } from "@chakra-ui/react";
import { LuGithub } from "react-icons/lu";
import { FaXTwitter } from "react-icons/fa6";
import { SiBuymeacoffee } from "react-icons/si";
import { projectLinks } from "../../config/projectLinks";
import { MAX_SELECTED } from "../../lib/modelCatalog";
import { CURRENCY_LIST } from "../../lib/pricing";
import { InfoIcon } from "../icons";
import "./AboutPopover.css";

/**
 * Header "About" affordance: an info pill that opens a small popover with the
 * app version, a short blurb, and links to the project's GitHub and X profiles.
 * Self-contained like ModelInfoPopover — the caller only drops it in a layout.
 *
 * The blurb is the one place a visitor reads what the app does before trying
 * it, so it tracks the real feature set: `MAX_SELECTED` and the currency list
 * are imported rather than written out (adding a currency to `CURRENCIES`
 * updates this sentence too), and the privacy sentence matches the promise the
 * FAQ in `src/content/seoContent.ts` makes (balance stays in the tab).
 */

/** "IDR or USD" today; scales to "IDR, USD, or EUR" as the registry grows. */
const currencyNames = new Intl.ListFormat("en", { type: "disjunction" }).format(
  CURRENCY_LIST,
);
export function AboutPopover() {
  return (
    <Popover.Root positioning={{ placement: "bottom-end" }}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="about-toggle"
          aria-label="About Token Calculator"
        >
          <span className="about-toggle-icon" aria-hidden="true">
            <InfoIcon />
          </span>
          About
        </button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner>
          <Popover.Content className="about-pop">
            <Popover.Arrow>
              <Popover.ArrowTip />
            </Popover.Arrow>
            <Popover.Body>
              {/* Titled via Popover.Title so the dialog has an accessible
                  name (role="dialog" is unannounced without one). asChild
                  keeps the styled <strong> as the rendered element. */}
              <Popover.Title asChild>
                <strong className="about-pop-title">Token Calculator</strong>
              </Popover.Title>
              <p className="about-pop-text">
                A pocket calculator for AI pricing: enter a balance in{" "}
                {currencyNames} and see how many tokens it buys on up to{" "}
                {MAX_SELECTED} models side by side. Prices come from a live
                catalog of per-million input, output, and cache-read rates, and
                the cache/input/output usage mix is adjustable, so the estimate
                matches how you actually call each model.
              </p>
              <p className="about-pop-text">
                Switch to Prompt tokens to count a prompt and any attached text
                or code files with each model’s own tokenizer, and see what that
                input costs before you send it.
              </p>
              <p className="about-pop-text">
                Each model shows how much of your balance it covers and how it
                compares with the best pick in the row, and any price can be
                edited inline for the current session. Everything is calculated
                in your browser — no account, no API key, and your balance is
                never sent anywhere.
              </p>
              <p className="about-pop-text">
                The catalog is compiled by hand from provider documentation, so
                a rate can be inaccurate or out of date. Please verify any
                pricing information with the official model provider before
                making decisions based on it.
              </p>
              <p className="about-pop-version">Version {__APP_VERSION__}</p>
              <div className="about-pop-links">
                <a
                  className="about-pop-link"
                  href={projectLinks.github}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <span className="about-pop-link-icon" aria-hidden="true">
                    <LuGithub />
                  </span>
                  GitHub
                </a>
                <a
                  className="about-pop-link"
                  href={projectLinks.x}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <span className="about-pop-link-icon" aria-hidden="true">
                    <FaXTwitter />
                  </span>
                  X (Twitter)
                </a>
                <a
                  className="about-pop-link"
                  href={projectLinks.buyMeACoffee}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  <span className="about-pop-link-icon" aria-hidden="true">
                    <SiBuymeacoffee />
                  </span>
                  Buy me a coffee
                </a>
              </div>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

export default AboutPopover;
