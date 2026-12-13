/**
 * The add-ons the desk works with. None is REQUIRED: without Live chat the
 * desk simply has no chat, without Holiday calendars staff type their closed
 * days, and without Forms nobody is asked "Did we help?".
 *
 *   Live chat           the chat channel: a chat becomes a ticket, or joins
 *                       one, and its lines are copied for staff alone.
 *   Holiday calendars   a country's public holidays, COPIED into the desk's
 *                       closed days (`closed_days.holiday_id` links each copy
 *                       to the holiday it came from): a target clock never
 *                       reads a holiday live, so a counted round never moves.
 *   Forms               the one rating question after a request is solved.
 *
 * Holiday calendars names this app from the add-ons release after 1.0.44
 * (`helpdesk ^0.2.0`); Live chat attaches to every app, and Forms has no
 * attach list.
 */
import { l } from "./labels.ts";

export const HOLIDAYS_RANGE = ">=1.0.45";
export const LIVE_CHAT_RANGE = ">=1.0.44";
export const FORMS_RANGE = ">=1.0.44";

export const ADD_ONS = {
  suggests: [
    { key: "live-chat", range: LIVE_CHAT_RANGE, checked: true, reason: l("Answer chats and turn them into tickets") },
    { key: "holiday-calendars", range: HOLIDAYS_RANGE, checked: true, reason: l("Copy public holidays into the desk's closed days") },
    { key: "forms", range: FORMS_RANGE, checked: false, reason: l("Ask customers \"Did we help?\" once a request is solved") },
  ],
};
