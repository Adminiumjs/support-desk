/**
 * SAMPLE legal texts, the owner's line and the accessibility statement for Preview and the demo only.
 *
 * Made up for the sample business; a real install's pages are the owner's own texts from Studio › Legal texts,
 * and an empty one is not linked. The app ships no legal text (product research, not legal advice). The bracketed
 * numbers are placeholders on purpose.
 */
import type { Announcement, LegalTexts } from "./port.ts";

export const SAMPLE_LEGAL: LegalTexts = {
  version: 3,
  publishedAt: "2026-12-01T09:00:00.000Z",
  texts: {
    legal_notice: "## Who runs this help centre\n\nHearth Devices Ltd, 9 Ember Lane, Bristol BS3 9ZZ, United Kingdom.\n\nRegistered in England and Wales, company number [company number]. VAT number [VAT number].\n\n## Contact\n\nPhone +44 117 496 0100. E-mail help@hearth.example.\n\n## Responsible for this content\n\nNiamh Brennan, director, at the address above.",
    privacy: "## Who we are\n\nHearth Devices Ltd runs this help centre. You can reach us at help@hearth.example or at 9 Ember Lane, Bristol BS3 9ZZ.\n\n## What we keep\n\nWhen you send a request we keep your name, your e-mail address, what you write and any files you attach, so we can answer you and see the history of your request.\n\n## Why we keep it\n\nWe use it to answer your request and the replies that follow. We don't sell it and we don't use it for advertising.\n\n## How long we keep it\n\n[How long the business keeps requests, and when they are removed.]\n\n## Your rights\n\nYou can ask for a copy of your data, ask us to correct it, or ask us to erase it. Send a request with the topic Data protection.",
  },
  // A business in Bristol writes in British English: a reader in another language is told so on the page.
  languages: { legal_notice: "en-GB", privacy: "en-GB" },
  identity: null,
};

/** The demo's `?legal=de`: the legal notice as a German Impressum, the case a reader in another language is told of. */
export const SAMPLE_LEGAL_GERMAN: LegalTexts = {
  ...SAMPLE_LEGAL,
  texts: {
    ...SAMPLE_LEGAL.texts,
    legal_notice: "## Impressum\n\nHearth Devices Ltd, 9 Ember Lane, Bristol BS3 9ZZ, Vereinigtes Königreich\n\nVertreten durch: Niamh Brennan (Geschäftsführerin)\n\nKontakt: Telefon +44 117 496 0100 · E-Mail help@hearth.example\n\nRegistereintrag: Companies House, England und Wales, Nummer [Registernummer]\n\nUmsatzsteuer-ID: [USt-IdNr.]\n\nVerantwortlich für den Inhalt: Niamh Brennan, Anschrift wie oben",
  },
  languages: { ...SAMPLE_LEGAL.languages, legal_notice: "de-DE" },
};

export const SAMPLE_ANNOUNCEMENT: Announcement = { text: "Our support team is closed on Fri 25 Dec and Mon 28 Dec. You can still send a request.", link: null };

/** The same line as the owner wrote it for two more languages, with the same facts: the others see the line above. */
export const SAMPLE_ANNOUNCEMENTS: Partial<Record<string, Announcement>> = {
  "de-DE": { text: "Unser Support-Team ist am Fr. 25. Dez. und Mo. 28. Dez. geschlossen. Sie können trotzdem eine Anfrage senden.", link: null },
  "ar-EG": { text: "فريق الدعم مغلق يوم الجمعة 25 ديسمبر ويوم الاثنين 28 ديسمبر. يمكنك مع ذلك إرسال طلب.", link: null },
};

export const SAMPLE_ACCESSIBILITY = { body: "We want everyone who owns a Hearth device to be able to use this help centre: to search the guides, send us a request and follow it.\n\n## How accessible this help centre is\n\nWe aim for WCAG 2.2 at level AA. You can use every page with a keyboard or a screen reader, make the text larger, and turn motion off under Preferences.\n\n## What we know is not right yet\n\nSome older articles have pictures without a written description. We are adding them.\n\n## Tell us about a problem\n\nIf something here doesn't work for you, send us a request, e-mail help@hearth.example or call +44 117 496 0100. Tell us the page and what happened.", updatedAt: "2026-11-02T09:00:00.000Z" };
