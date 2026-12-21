/**
 * What a ticket's code starts with: `HD-1001`. The same in every install, so
 * it names no company; the sample's tickets carry it too, because Adminium
 * checks a sample's codes against the manifest's.
 *
 * Changing it renames nothing: a code is written once, when its ticket opens,
 * so a desk set up on 0.2.0 keeps the `HH-` codes it has already given out.
 */
export const TICKET_PREFIX = "HD-";
