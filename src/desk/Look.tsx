/**
 * THE HELP CENTRE'S LOOK, on Desk settings: one of the three built-in looks,
 * the owner's accent (held by the kit so words stay readable on it), faces
 * from the look's own list, the kit's corners, and the owner's line on top of
 * every page, in each language the help centre shows.
 *
 * A skin package is not one of the looks here: Adminium wears it, and the
 * banner says so (the help centre's own choice, or the server's for every
 * help centre). Colours and corners stay the owner's while it is worn; only
 * the faces are the package's.
 *
 * "Make it live" saves the pane; a field that would not hold disables it,
 * and the bar names the field.
 */
import { holdOwnerTheme, SHAPE_RADII } from "@adminiumjs/skin-kit";
import { Info, Layers, Plus, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { FACES, FRONT_DESK_LOOK, LOOKS, LOOK_TINT } from "../help/looks.ts";
import { LOCALE_TAGS, LOCALES, type LocaleTag } from "../i18n/locales.ts";
import { Btn, Callout, Form, RadioField, SelectField, TextField } from "./blocks.tsx";
import { useDeskI18n } from "./i18n.tsx";
import type { AnnouncementLine, DeskSettings, LookSettings, WornPackage } from "./setup-port.ts";
import { getSetup } from "./setup-store.ts";
import { showToast, useDesk } from "./store.ts";
import { readOf } from "./use-read.ts";

const HEX = /^#[0-9a-f]{6}$/i;
/** A link the help centre follows: its own page, or a web address. */
export const linkOk = (s: string): boolean => s.trim() === "" || /^\/(?!\/)/.test(s.trim()) || /^https?:\/\/[^\s]+$/i.test(s.trim());
const groundOf = (look: LookSettings["look"]) => (look === "hearth" ? FRONT_DESK_LOOK : LOOKS[look]);

/** The accent as customers will see it in each theme: the kit's held pair, or the look's own where nothing was typed. */
export function shownAccent(look: LookSettings["look"], accent: string, accentDark: string): { light: string | null; dark: string | null } {
  const held = holdOwnerTheme(
    groundOf(look),
    { accent: HEX.test(accent) ? accent : null, accentDark: HEX.test(accentDark) ? accentDark : null, headingFace: null, textFace: null, shape: null },
    { faces: FACES, accentSoft: { light: LOOK_TINT / 100, dark: LOOK_TINT / 100 } },
  );
  return { light: held.accentPair?.light ?? null, dark: held.accentPair?.dark ?? null };
}

export function LookPane({ settings, worn, onSaved }: { settings: DeskSettings; worn: WornPackage; onSaved: (s: DeskSettings) => void }): ReactNode {
  const i18n = useDeskI18n();
  const { t } = i18n;
  const start = settings.look;
  const [look, setLook] = useState(start.look);
  const [accent, setAccent] = useState(start.accent ?? "");
  const [accentDark, setAccentDark] = useState(start.accentDark ?? "");
  const [heading, setHeadingFace] = useState(start.headingFace ?? "");
  const [textFace, setTextFace] = useState(start.textFace ?? "");
  const [shape, setShape] = useState<string>(start.shape ?? "");
  const [business, setBusiness] = useState(settings.businessName);
  const [line, setLine] = useState<AnnouncementLine>(start.announcement);
  const [lines, setLines] = useState<Record<string, AnnouncementLine>>(start.announcements);
  const [adding, setAdding] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const faces = groundOf(look).faces ?? { heading: [], text: [] };
  const shown = useMemo(() => shownAccent(look, accent, accentDark), [look, accent, accentDark]);
  // What would not hold, first first: "Make it live" waits for it.
  const wrong: { field: string; error: string }[] = [
    ...(accent !== "" && !HEX.test(accent) ? [{ field: t("lkAccent"), error: t("hexErr") }] : []),
    ...(accentDark !== "" && !HEX.test(accentDark) ? [{ field: t("lkAccentDark"), error: t("hexErr") }] : []),
    ...(!linkOk(line.link ?? "") ? [{ field: t("lkLink"), error: t("linkErr") }] : []),
    ...Object.entries(lines).flatMap(([tag, l]) => (!linkOk(l.link ?? "") ? [{ field: `${t("lkLink")} (${LOCALES[tag as LocaleTag]?.native ?? tag})`, error: t("linkErr") }] : [])),
  ];
  const changed =
    look !== start.look ||
    accent !== (start.accent ?? "") ||
    accentDark !== (start.accentDark ?? "") ||
    heading !== (start.headingFace ?? "") ||
    textFace !== (start.textFace ?? "") ||
    shape !== (start.shape ?? "") ||
    business !== settings.businessName ||
    JSON.stringify(line) !== JSON.stringify(start.announcement) ||
    JSON.stringify(lines) !== JSON.stringify(start.announcements);
  const live = () => {
    if (wrong.length > 0) {
      useDesk.setState({ said: `${wrong[0]!.field}: ${wrong[0]!.error}` });
      return;
    }
    setBusy(true);
    getSetup()
      .saveSettings({
        businessName: business,
        look: {
          look,
          accent: accent === "" ? null : accent,
          accentDark: accentDark === "" ? null : accentDark,
          headingFace: heading === "" ? null : heading,
          textFace: textFace === "" ? null : textFace,
          shape: shape === "square" || shape === "soft" || shape === "round" ? shape : null,
          announcement: line,
          announcements: lines,
        },
      })
      .then(
        (next) => {
          setBusy(false);
          onSaved(next);
          showToast(t("lkLive"));
        },
        (e: unknown) => {
          setBusy(false);
          showToast(readOf(e).state === "refused" ? t("setupRefused") : t("saveLost"));
        },
      );
  };
  const others = LOCALE_TAGS.filter((tag) => !(tag in lines));
  const radius = (s: keyof typeof SHAPE_RADII) => SHAPE_RADII[s]["--radius-card"];

  return (
    <Form title={t("lkTitle")} sub={t("lkSub")} actions={[{ label: t("lkMakeLive"), primary: true, disabled: busy || !changed || wrong.length > 0, onClick: live }]} onSubmit={live}>
      {worn.state !== "none" && (
        <Callout
          tone="info"
          icon={Layers}
          title={worn.state === "server" ? t("wornServer", { name: worn.name ?? "" }) : t("wornOwn", { name: worn.name ?? "" })}
          text={worn.state === "server" ? t("wornServerText") : t("wornOwnText")}
        />
      )}
      <RadioField
        label={t("lkLook")}
        value={look}
        onChange={(v) => setLook(v as LookSettings["look"])}
        options={(["hearth", "editorial", "lantern"] as const).map((l) => ({ value: l, label: t(`look_${l}`), sub: t(`lookSub_${l}`) }))}
      />
      <TextField label={t("lkBusiness")} value={business} onChange={setBusiness} hint={t("lkBusinessHint")} />
      <div className="bk-grid2">
        <TextField label={t("lkAccent")} value={accent} mono onChange={setAccent} hint={accent === "" ? t("lkAccentOwn") : HEX.test(accent) && shown.light !== null && shown.light.toLowerCase() !== accent.toLowerCase() ? t("lkShownAs", { hex: shown.light }) : t("hexHint")} error={wrong.some((w) => w.field === t("lkAccent")) ? t("hexErr") : ""} />
        <TextField
          label={t("lkAccentDark")}
          value={accentDark}
          mono
          onChange={setAccentDark}
          hint={accentDark === "" ? (accent === "" ? t("lkAccentOwn") : t("lkDarkFollows", { hex: shown.dark ?? "" })) : HEX.test(accentDark) && shown.dark !== null && shown.dark.toLowerCase() !== accentDark.toLowerCase() ? t("lkShownAs", { hex: shown.dark }) : t("hexHint")}
          error={wrong.some((w) => w.field === t("lkAccentDark")) ? t("hexErr") : ""}
        />
        <SelectField label={t("lkHeadingFace")} value={heading} onChange={setHeadingFace} options={[{ value: "", label: t("lkOwn") }, ...faces.heading.map((f) => ({ value: f, label: f }))]} hint={worn.state === "none" ? t("lkFacesHint") : t("lkFacesWorn")} />
        <SelectField label={t("lkTextFace")} value={textFace} onChange={setTextFace} options={[{ value: "", label: t("lkOwn") }, ...faces.text.map((f) => ({ value: f, label: f }))]} />
      </div>
      <RadioField
        label={t("lkCorners")}
        value={shape}
        onChange={setShape}
        options={[{ value: "", label: t("lkOwn"), sub: t("lkOwnCorners") }, ...(["square", "soft", "round"] as const).map((s) => ({ value: s, label: t(`shape_${s}`), sub: radius(s) }))]}
      />
      <fieldset className="bk-cond bk-cond-wide">
        <legend>{t("lkLine")}</legend>
        <TextField label={t("lkLineText")} value={line.text} onChange={(v) => setLine({ ...line, text: v })} hint={t("lkLineHint")} />
        <TextField label={t("lkLink")} value={line.link ?? ""} mono onChange={(v) => setLine({ ...line, link: v === "" ? null : v })} error={linkOk(line.link ?? "") ? "" : t("linkErr")} />
        <TextField label={t("lkLinkLabel")} value={line.linkLabel ?? ""} onChange={(v) => setLine({ ...line, linkLabel: v === "" ? null : v })} />
      </fieldset>
      {Object.entries(lines).map(([tag, l]) => (
        <fieldset key={tag} className="bk-cond bk-cond-wide" lang={tag}>
          <legend>{t("lkLineIn", { lang: LOCALES[tag as LocaleTag]?.native ?? tag })}</legend>
          <TextField label={t("lkLineText")} value={l.text} onChange={(v) => setLines({ ...lines, [tag]: { ...l, text: v } })} />
          <TextField label={t("lkLink")} value={l.link ?? ""} mono onChange={(v) => setLines({ ...lines, [tag]: { ...l, link: v === "" ? null : v } })} error={linkOk(l.link ?? "") ? "" : t("linkErr")} />
          <TextField label={t("lkLinkLabel")} value={l.linkLabel ?? ""} onChange={(v) => setLines({ ...lines, [tag]: { ...l, linkLabel: v === "" ? null : v } })} />
          <Btn
            small
            a={{
              label: t("remove"),
              name: t("removeOf", { name: LOCALES[tag as LocaleTag]?.native ?? tag }),
              icon: X,
              onClick: () => {
                const { [tag]: _, ...rest } = lines;
                setLines(rest);
              },
            }}
          />
        </fieldset>
      ))}
      {others.length > 0 && (
        <div className="bk-add-row">
          <SelectField label={t("lkAddLang")} value={adding} onChange={setAdding} options={[{ value: "", label: t("pickOne") }, ...others.map((tag) => ({ value: tag, label: LOCALES[tag].native }))]} hint={t("lkAddLangHint")} />
          <Btn
            small
            a={{
              label: t("lkAddLine"),
              icon: Plus,
              disabled: adding === "",
              onClick: () => {
                setLines({ ...lines, [adding]: { text: "", link: line.link, linkLabel: null } });
                setAdding("");
              },
            }}
          />
        </div>
      )}
      {wrong.length > 0 && (
        <span className="bk-error" role="alert">
          <Info size={14} aria-hidden />
          {t("lkWaits", { field: wrong[0]!.field })}
        </span>
      )}
    </Form>
  );
}
