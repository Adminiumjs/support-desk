/**
 * The slots' props, built from what the help centre already reads: the desk's
 * settings (its name, logo, the owner's line, the hours) and the reader's own
 * state. Nothing here reads a row a slot is not given.
 */
import { LOCALES } from "../../i18n/locales.ts";
import { useHelpData } from "../data.tsx";
import { useHelpI18n } from "../i18n.tsx";
import { hoursText } from "../shell/Shell.tsx";
import { useHelp, usePort } from "../store.ts";
import type { SlotInput } from "./props.ts";

export function useHeaderInput(): SlotInput<"header"> {
  const { t, locale } = useHelpI18n();
  const { settings } = useHelpData();
  const port = usePort();
  useHelp((s) => s.readerVersion);
  const view = useHelp((s) => s.route.view);
  const reader = port.reader();
  const logo = settings.look.logo;
  return {
    name: settings.name,
    logo: logo === null ? null : { url: logo, alt: "" },
    search: settings.kbOn && view !== "home" ? { label: t("search"), to: "help" } : null,
    language: { label: LOCALES[locale].native, tag: locale },
    account: reader.kind === "guest" ? { label: t("signIn"), to: "signin" } : { label: t("myRequests"), to: "requests" },
    newRequest: settings.webFormOn ? { label: t("newRequest"), to: "new" } : null,
  };
}

export function useFooterInput(): SlotInput<"footer"> {
  const { t, weekday, locale } = useHelpI18n();
  const { settings } = useHelpData();
  return { hours: settings.hours === null ? null : hoursText(settings.hours, weekday, t, locale) };
}

/** The owner's one line in the reader's language, else the desk's own; null while it is empty (nothing is drawn). */
export function useAnnouncementInput(): SlotInput<"announcement"> | null {
  const { settings } = useHelpData();
  const { locale } = useHelpI18n();
  return settings.announcements[locale] ?? settings.announcement;
}
