/*
 * VENDORED VERBATIM from packages/manifest/src/desk/index.ts.
 * Never hand-edit this copy: change the monorepo package and re-run
 * `node scripts/sync-desk-core.mjs`. The only edit is `.js` specifiers
 * becoming `.ts`.
 */
/**
 * The pure desk core: working time, a ticket's clocks, and what a mail may do. No zod, no I/O, and
 * no import but its own files, so an app can vendor it and its sample can never
 * disagree with the engine. Flat on purpose: the app's sync copies `desk/*.ts`.
 */
export * from './zone.ts';
export * from './calendar.ts';
export * from './clock.ts';
export * from './report.ts';
export * from './mail.ts';
export * from './route.ts';
export * from './staff.ts';
