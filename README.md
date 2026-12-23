# Postflight

**Rewind your agent.** Several AI agents work together in a company. One makes a small mistake, and the next ones build on it. Postflight walks back to the first wrong step, lets you fix it, and runs only what built on it again.

![A map of a small company. The search went back from a wrong delivery to the Quote agent, which wrote 12 pieces instead of 120.](docs/images/first-wrong-step.jpg)

> **This is a working prototype, not a product.** The agents in the demo follow fixed rules, they are not AI models. Recording, search, rewind and replay are real: every number on the screen is computed. There are no customers and no hosted version.

## The example

A customer orders 12 boxes. The catalogue says 10 pieces per box. The quote agent writes 12 pieces instead of 120. Contract, order, picking, shipping and invoice all do their job correctly, with the wrong number.

1. The delivery looks wrong. Everything it builds on is suspect, itself included: 10 possible causes.
2. Postflight checks each of them only against what that step itself had read. 6 did their job, 3 are original data that nobody computed, and the quote is left.
3. It shows what will be undone (12 steps), what stays (7) and what has already left the company (2). Nothing happens without a yes.
4. You change the agent's instruction or add a check. 11 steps run again, 1 is reused because nothing it read had changed.

![The same map after the repair, with the values before and after beside it.](docs/images/right-again.jpg)

## What works

- **Break it yourself.** Change the result of any step that has a rule, and the search finds it. An automatic test does this for every field of all 26 such steps.
- **Two companies:** an order with 19 steps and a customer support case with 18.
- **Two ways to fix:** change the instruction, or add a check that stops the same mistake next time.
- **A log that shows changes.** Every entry carries the hash of the one before it. Entries missing at the end would not show.
- **Your own log.** Load a file in the format of [`kern/example-log.jsonl`](kern/example-log.jsonl) and see who built on what.
- Runs are saved in the browser. The app is usable on a phone.

## What is missing

- **Real AI agents.** The interface, the server function and the limits are written and tested with made-up answers. They have never run against a real model.
- **Accounts.** Sign-in and saving to the cloud are written and tested with a local Supabase. No real project is connected, so the app does not show them.
- **Your own agents.** A loaded log can be read and traced, but not checked by rules and not run again.
- Tried only in Chromium, not on a real phone.

## Start it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```
npm ci
npm run dev
```

Then open the address it prints. To show the demo on a computer without Node or internet, run `npm run build:demo`. It writes `dist-demo/Postflight-Demo.html`, one file that opens with a double click.

## Read the code

Start with [`src/core/postflight.ts`](src/core/postflight.ts): record, find, rewind and run again, without any interface code.

| Folder | What is in it |
|---|---|
| `src/core/` | the log, the search, the rewind, the replay |
| `src/companies/` | the steps and rules of the two companies |
| `src/app/` | the interface, in plain TypeScript without a framework |
| `src/ai/`, `supabase/` | prepared AI agents, accounts and database rules |
| `src/storage/` | saving, in the browser or in an account |
| `tests/` | unit, database and browser tests |
| `docs/` | [specification](docs/SPEC.md), [decisions](docs/DECISIONS.md), [status](docs/STATUS.md); concept and setup guides in German |
| `kern/`, `website-quelle/`, `film-bilder/` | the nine original tests of the core with an example log, and the source and stills of the concept website |

```
npm test               # core, companies, storage
npm run test:browser   # builds the app and clicks through it in Chromium, needs: npx playwright install chromium
npm run build          # checks types, writes dist/
```

Built with Vite and TypeScript, largely written with Claude Code.
