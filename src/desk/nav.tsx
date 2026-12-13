/**
 * The desk's sections, grouped as the comp's sidebar groups them, each shown
 * only to a person whose role reaches it: Work (the queue, customers) for
 * those who work tickets, the help centre's parts, Setup for a desk admin
 * (only its held mail for a holder of the release right),
 * Insight for a role with the reports right.
 */
import { BookOpen, ChartColumn, Clock, Inbox, Mail, MailWarning, MessageSquareText, Users } from "lucide-react";
import type { ReactNode } from "react";

import { useDeskI18n } from "./i18n.tsx";
import { useDesk, type Section } from "./store.ts";

export interface NavItem {
  section: Section;
  label: string;
  icon: ReactNode;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export function useNavGroups(): NavGroup[] {
  const { t } = useDeskI18n();
  const me = useDesk((s) => s.me);
  const groups: NavGroup[] = [];
  const works = me?.works === true;
  if (works)
    groups.push({
      label: t("navWork"),
      items: [
        { section: "queue", label: t("navQueue"), icon: <Inbox size={16} aria-hidden /> },
        { section: "customers", label: t("navCustomers"), icon: <Users size={16} aria-hidden /> },
      ],
    });
  const help: NavItem[] = [{ section: "kb", label: t("navKb"), icon: <BookOpen size={16} aria-hidden /> }];
  if (works) help.push({ section: "replies", label: t("navReplies"), icon: <MessageSquareText size={16} aria-hidden /> });
  groups.push({ label: t("navHelp"), items: help });
  if (me?.rights.settings === true)
    groups.push({
      label: t("navSetup"),
      items: [
        { section: "inboxes", label: t("navInboxes"), icon: <Mail size={16} aria-hidden /> },
        { section: "targets", label: t("navTargets"), icon: <Clock size={16} aria-hidden /> },
      ],
    });
  // A team lead releases held mail without the rest of the setup: the section opens on it, its only tab.
  else if (me?.rights.release === true) groups.push({ label: t("navSetup"), items: [{ section: "inboxes", label: t("tabHeld"), icon: <MailWarning size={16} aria-hidden /> }] });
  if (me?.rights.reports === true) groups.push({ label: t("navInsight"), items: [{ section: "reports", label: t("navReports"), icon: <ChartColumn size={16} aria-hidden /> }] });
  return groups;
}
