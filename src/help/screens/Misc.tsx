/** Not found, and the legal pages' frame. */
import { ArrowLeft, Compass, FileText } from "lucide-react";

import { useHelpI18n, type HelpKey } from "../i18n.tsx";
import { Go, useFocusHeading } from "../ui.tsx";

export function NotFound() {
  const { t } = useHelpI18n();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="narrow w560">
      <div className="card state">
        <span className="tile s52 plain" aria-hidden="true">
          <Compass size={24} />
        </span>
        <h1 ref={heading} tabIndex={-1}>
          {t("nfTitle")}
        </h1>
        <p>{t("nfLead")}</p>
        <div className="btns">
          <Go to={{ view: "home" }} className="btn primary">
            {t("nfBtn")}
          </Go>
        </div>
      </div>
    </div>
  );
}

/** A legal page. Its text comes from the server's kept texts (drawn with the legal kit's reader). */
export function LegalPage({ page }: { page: "legal-notice" | "privacy" | "accessibility" }) {
  const { t } = useHelpI18n();
  const heading = useFocusHeading<HTMLHeadingElement>();
  return (
    <div className="page w780">
      <Go to={{ view: "home" }} className="backlink">
        <ArrowLeft size={17} aria-hidden="true" className="flip" />
        {t("helpHome")}
      </Go>
      <h1 ref={heading} tabIndex={-1} className="h1">
        {t(`legal_${page}` as HelpKey)}
      </h1>
      <div className="state dashed">
        <span className="tile s52 plain" aria-hidden="true">
          <FileText size={24} />
        </span>
        <p>{t("fillsIn")}</p>
      </div>
    </div>
  );
}
