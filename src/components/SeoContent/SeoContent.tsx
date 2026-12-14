import { memo } from "react";
import { seoContent } from "../../content/seoContent";
import { FAQ_SECTION_ID } from "../../content/seoRender";
import { site } from "../../config/site";
import "./SeoContent.css";

/**
 * Editorial copy under the calculator: what a token costs, how the estimate is
 * built, what it leaves out, and the FAQ.
 *
 * This is not decoration. A calculator alone gives a search or answer engine
 * almost nothing to quote, so the page would compete only on its title; these
 * sections carry the definition, the method, and the questions people actually
 * ask. The text comes from `src/content/seoContent.ts`, which the build also
 * renders into the pre-hydration HTML and the JSON-LD, so the words a visitor
 * reads, the words a crawler indexes, and the structured data always match.
 *
 * Memoised on purpose: it takes no props and only reads module constants, while
 * its parent re-renders on every balance keystroke, currency switch, and catalog
 * arrival.
 */
export const SeoContent = memo(function SeoContent() {
  const { footer } = seoContent;

  return (
    <div className="seo-panel">
      {seoContent.sections.map((section) => {
        // One element for both list kinds; index keys are safe because the copy is
        // static and never reordered (and repeated list items are allowed).
        const List = section.list?.ordered ? "ol" : "ul";
        return (
          <section key={section.id} id={section.id} className="seo-block">
            <h2 className="seo-heading">{section.heading}</h2>
            {section.paragraphs.map((paragraph, index) => (
              <p key={index} className="seo-text">
                {paragraph}
              </p>
            ))}
            {section.list && (
              <List className="seo-list">
                {section.list.items.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </List>
            )}
          </section>
        );
      })}

      <section id={FAQ_SECTION_ID} className="seo-block">
        <h2 className="seo-heading">{seoContent.faqHeading}</h2>
        {/* Question/answer pairs, not a <dl>: the answers are full sentences and
            the headings give an extractor the boundary between one answer and
            the next. */}
        {seoContent.faqs.map((faq, index) => (
          <div key={faq.question} className="seo-faq-item">
            {/* Mirrors the id `renderFaq` gives the pre-hydration shell's
                headings, so a #faq-N deep link keeps its target after mount. */}
            <h3 id={`faq-${index + 1}`} className="seo-question">{faq.question}</h3>
            <p className="seo-text">{faq.answer}</p>
          </div>
        ))}
      </section>

      <footer className="seo-foot">
        <p>
          {footer.reviewNote} —{" "}
          <a href={site.issues} target="_blank" rel="noreferrer noopener">
            {footer.reportLabel}
          </a>
          .
        </p>
        <p>
          {footer.authorNote}. Source on{" "}
          <a href={site.repo} target="_blank" rel="noreferrer noopener">
            {footer.sourceLabel}
          </a>
          .
        </p>
      </footer>
    </div>
  );
});
