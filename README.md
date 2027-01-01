# Support Desk

A help desk for a small support team, installed into [Adminium](https://adminium.dev) on your own
database: one queue, replies by e-mail, internal notes, reply targets that count only your working
hours, a help centre, a status page, and a customer's own requests.

Customers write by e-mail, through the help centre's form or, with Live chat, from a chat on your
website. Each request becomes a ticket. The team answers from Adminium, and the customer reads the
replies by e-mail or on the help centre, signed in with an e-mailed link. Adminium checks every read
and write: an agent sees the tickets of their own teams and the ones handed to them, a ticket changes
only through the desk's own rules, and a customer sees only their own requests.

The sample is **Hearth**, a fictional maker of smart-home devices (thermostats, doorbells, plugs and
sensors), with its tickets, articles, teams and working hours.

## What it needs

- Adminium **0.4.34** or later, on SQLite, Postgres or MySQL.
- A mailbox connected in Adminium, so customers' e-mails become tickets and replies go out.
- Nothing else. Three add-ons are offered at install, and the desk works with none of them:

| Add-on | Offered | What it adds |
|---|---|---|
| **Live chat** | ticked | Answer chats from your website, and turn a chat into a ticket or add it to one. |
| **Holiday calendars** | ticked | Copy a country's public holidays into the desk's closed days. |
| **Forms & surveys** | unticked | Ask "Did we help?" once a request is solved. |

## What it does

- **For the team** (inside Adminium): the queue with saved views, a ticket with its thread, notes
  and files, saved replies, customers, held mail (an e-mail whose sender could not be proven), merging
  tickets, reports by team, and the desk's setup: inboxes, who is on which team, routing, reply
  targets, working hours and closed days, the help centre's articles and the status page. Products and
  the desk's settings also have a page in the app's section in Adminium.
- **For customers** (the help centre, its own pages): search and read the articles, open a request,
  follow their requests and reply, the service status, and the legal pages. A business can give the
  help centre its own look with a skin.
- **For another service:** a key whose role is **Service intake** opens requests through the desk's
  trusted door, for a person that service has signed in or for a guest who confirms by e-mail. The
  role holds that one right and nothing else.

## Roles

| Role | What it may do |
|---|---|
| **Agent** | Their teams' tickets and any handed to them: reply, note, take; their own saved replies; read customers and the help centre; with Live chat, answer chats. |
| **Team lead** | Also: hand tickets to anyone, merge, release held mail, the shared saved replies, their teams' reports. |
| **Knowledge editor** | The help centre's articles and categories, nothing else. |
| **Desk admin** | Also: inboxes, routing, reply targets, hours, the status page and the desk's settings; every ticket; a person's data export and erasure. |
| **Service intake** | For an API key only: opens requests through the trusted door. |

## Points to check

Where the law or the tax office may ask something of your desk, the app says what it does, why that
can matter and what we chose. Adminium lists these points beside your legal texts, in eight
languages, each until you mark it as checked. Nothing is blocked while one is open. They are product
research, not legal advice: requests about personal data, mail that waits, complaints, how long
tickets are kept, ratings of your team, automatic answers and more
([`src/legal/points-to-check.json`](src/legal/points-to-check.json)).

Two of them are worth reading before you switch something on:

- **"Did we help?"** goes to every customer with a confirmed address, also to one who said no to
  surveys: the desk can't leave one person out yet. It is off until you switch it on.
- **The month for a request about personal data** starts, for somebody who isn't signed in, when they
  confirm their address. The law counts from the day the request reached you, so count from that day.

## Install

Install it from **Apps** in your Adminium. The
sample data can be shown at install and removed later, leaving only the starting rows.

## Updating to the next version

Update Adminium to 0.4.34 or later first: an older one refuses this version. There is nothing else to
do before, and no ticket, setting or text of yours changes. Afterwards the points to check stand
beside your legal texts. Beside the request form, the line on the sender's name and address no longer says
that they are used *only* to answer, so look whether your privacy page names every use.

## Develop

```bash
npm install
npm run dev
```

| Script | What it does |
|---|---|
| `npm run dev` | Start the Vite dev server. |
| `npm test` | The unit and screen tests. |
| `npm run contract` | The contract tests: install, update and each role's screens against a real Adminium (`ADMINIUM_REPO`). |
| `npm run manifest` | Write `manifest.json` from `src/manifest/`. Edit those modules, never the JSON. |
| `npm run build:surface` | Build the team's and the customers' pages. |

## License

[MIT](LICENSE). Earlier versions of this code were licensed under AGPL-3.0.

## Building on this app with a coding agent

The Adminium skills teach Claude Code, Codex and other agents to build and change an app:
`npx skills add Adminiumjs/skills` — https://github.com/Adminiumjs/skills
