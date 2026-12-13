/**
 * THE HELP CENTRE'S LEGAL PARTS.
 *
 *   - The band links only the written pages, in its order (legal notice, privacy, accessibility), after the footer
 *     and outside every slot; with nothing written there is no band.
 *   - A page's name is Studio's for the server's texts (the legal kit's, in the reader's language), the app's own for
 *     the accessibility statement.
 *   - A written page draws its text through the kit's small Markdown as text, its version line in the reader's
 *     language (Arabic: the month in words, Western digits), and the business after the legal notice.
 *   - An unwritten page is "not found" to a customer; the empty accessibility statement says why it is hidden, in
 *     Preview only.
 *   - A privacy line links Privacy only while it is written.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

import { HelpDataContext, type HelpData } from "./data.tsx";
import { HelpI18nProvider } from "./i18n.tsx";
import { bandPages, serverPageName, written } from "./legal.ts";
import { NO_LEGAL, type HelpPort, type LegalTexts } from "./port.ts";
import { SAMPLE_LEGAL } from "./sample-legal.ts";
import { sampleHelpPort } from "./sample-port.ts";
import { LegalBand, LegalPage } from "./screens/Legal.tsx";
import { setPort } from "./store.ts";
import { PrivacyLine } from "./ui.tsx";

const A11Y = { accessibility: { body: "We aim for WCAG 2.2 AA.", updatedAt: "2026-11-02T09:00:00.000Z" } };
const NONE = { accessibility: null };

describe("which legal pages are written", () => {
  it("links only the written pages, in the band's order", () => {
    expect(bandPages(SAMPLE_LEGAL, A11Y)).toEqual(["legal-notice", "privacy", "accessibility"]);
    expect(bandPages(SAMPLE_LEGAL, NONE)).toEqual(["legal-notice", "privacy"]);
    expect(bandPages(NO_LEGAL, NONE)).toEqual([]);
    const privacyOnly: LegalTexts = { ...SAMPLE_LEGAL, texts: { privacy: "# Privacy\n\nWe keep little." } };
    expect(bandPages(privacyOnly, NONE)).toEqual(["privacy"]);
    expect(written("legal-notice", { ...SAMPLE_LEGAL, texts: { legal_notice: "   " } }, NONE)).toBe(false);
  });

  it("names the server's texts as Studio does, in the reader's language", () => {
    expect(serverPageName("legal-notice", "en-US")).toBe("Legal notice");
    expect(serverPageName("legal-notice", "de-DE")).toBe("Impressum");
    expect(serverPageName("privacy", "fr-FR")).not.toBe("Privacy");
    expect(serverPageName("privacy", "ar-EG")).toMatch(/[؀-ۿ]/);
  });
});

describe("the legal band and pages, drawn", () => {
  let port: HelpPort;
  const dataOf = async (p: HelpPort): Promise<HelpData> => {
    const [settings, topics, products, categories, articles, legal] = await Promise.all([p.settings(), p.topics(), p.products(), p.categories(), p.articles(), p.legal()]);
    return { settings, topics, products, categories, articles, incidents: [], legal };
  };
  const draw = (data: HelpData, node: ReactNode, locale = "en-US") => {
    localStorage.setItem("helpdesk-locale", locale);
    return renderToStaticMarkup(
      <HelpI18nProvider>
        <HelpDataContext.Provider value={data}>{node}</HelpDataContext.Provider>
      </HelpI18nProvider>,
    );
  };

  beforeAll(() => {
    (globalThis as { window?: unknown }).window ??= { location: { pathname: "/", search: "" } };
    const store = new Map<string, string>();
    (globalThis as { localStorage?: unknown }).localStorage ??= { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
    port = sampleHelpPort();
    setPort(port);
  });

  it("draws the band outside every slot, with the written pages only", async () => {
    const html = draw(await dataOf(port), <LegalBand />);
    expect(html).toMatch(/^<nav class="band" aria-label="Legal" data-kit-band="" data-legal="band">/);
    expect(html).not.toContain("data-slot");
    expect([...html.matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => m[1])).toEqual(["Legal notice", "Privacy", "Accessibility"]);
    expect(draw(await dataOf(sampleHelpPort({ noLegal: true, emptyAccessibility: true })), <LegalBand />)).toBe("");
  });

  it("draws the legal notice with its version line and blocks as text, never as markup", async () => {
    const data = await dataOf(port);
    const html = draw(data, <LegalPage page="legal-notice" />);
    expect(html).toContain('data-legal="version"');
    expect(html).toContain('<bdi dir="ltr">3</bdi> · <bdi>December 1, 2026</bdi>');
    expect(html).toContain('data-legal="legal_notice"');
    expect(html).toContain("<h2>");
    const hostile = { ...data, legal: { ...data.legal, texts: { legal_notice: "# Us\n\n<script>alert(1)</script> and [x](javascript:alert(1))" } } };
    const out = draw(hostile, <LegalPage page="legal-notice" />);
    expect(out).not.toContain("<script>");
    expect(out).not.toContain('href="javascript:');
  });

  it("writes the version date in the reader's language: Arabic months in words, Western digits", async () => {
    const html = draw(await dataOf(port), <LegalPage page="privacy" />, "ar-EG");
    const version = html.slice(html.indexOf('data-legal="version"'), html.indexOf("</p>", html.indexOf('data-legal="version"')));
    expect(version).toMatch(/ديسمبر/);
    expect(version).toMatch(/2026/);
  });

  it("adds the business after the legal notice, when Adminium serves it", async () => {
    const data = await dataOf(port);
    const identity = { name: "Hearth Devices Ltd", address: "9 Ember Lane, Bristol", email: "help@hearth.example", phone: "+44 117 496 0100", vatId: "GB123" };
    const html = draw({ ...data, legal: { ...data.legal, identity } }, <LegalPage page="legal-notice" />);
    expect(html).toContain('data-legal="business"');
    expect(html).toContain('href="mailto:help@hearth.example"');
    expect(html).toContain("VAT number");
    expect(draw({ ...data, legal: { ...data.legal, identity } }, <LegalPage page="privacy" />)).not.toContain('data-legal="business"');
  });

  it("hides an unwritten page from a customer, and says why in Preview", async () => {
    const empty = await dataOf(sampleHelpPort({ emptyAccessibility: true, noLegal: true }));
    // The sample port is Preview: the empty statement explains itself.
    expect(draw(empty, <LegalPage page="accessibility" />)).toContain("Hidden until you write it");
    // A legal text the owner hasn't written is not found, in Preview too.
    expect(draw(empty, <LegalPage page="privacy" />)).not.toContain("Version");
    setPort({ ...port, kind: "public" } as HelpPort);
    expect(draw(empty, <LegalPage page="accessibility" />)).not.toContain("Hidden until you write it");
    setPort(port);
  });

  it("links Privacy from a privacy line only while it is written", async () => {
    expect(draw(await dataOf(port), <PrivacyLine which="privacySend" />)).toMatch(/<a [^>]*href="[^"]*privacy"/);
    const none = draw(await dataOf(sampleHelpPort({ noLegal: true })), <PrivacyLine which="privacySend" />);
    expect(none).not.toContain("<a ");
    expect(none).toContain("privacy");
  });
});
