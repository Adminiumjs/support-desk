/** Not found. */
import { Compass } from "lucide-react";

import { useHelpI18n } from "../i18n.tsx";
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
