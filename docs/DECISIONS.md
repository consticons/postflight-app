# Decisions

Open points that were decided without asking: what was open, what was chosen, how to change it.

## Made before the first night (22 December 2026)

- **Account:** first screen offers sign-in, but Postflight also works without one. Reason: Supabase comes later, and visitors should be able to try it at once. To change: require sign-in on the first screen.
- **Publishing:** only by hand, with the workflow "Publish test version". It builds `claude/night`.
- **Two Supabase projects,** one per app, so that each can be changed or deleted alone.

## Task 1, base (22 December 2026)

- **One core, not two.** The code moved from `kern/` to `src/core/` and `src/companies/order.ts`. `kern/core.mjs` and `kern/scenario.mjs` only pass it on, so `kern/test.mjs` stays exactly as it was. To change: import `src/` directly in the tests and delete the two files. The untyped original is in commit `d037c05`.
- **Tests run on Node itself,** which reads TypeScript since 22.18. No test framework. To change: add Vitest.
- **`npm test` has no browser in it.** `npm run test:browser` builds the app, serves it from a subfolder and clicks through. To change: join both in `package.json`.
- **Playwright is fixed to 1.63.0,** the version that matches the Chromium installed on the build machine. A newer one needs its own download.
- **Routes:** `#/` first screen, `#/run` the company. An unknown route shows the first screen. Change in `src/app/main.ts`.
- **The run is computed first, then shown step by step** with a short pause, because the net needs all places before the first step appears. Every row and line comes from the log. Change in `src/app/screens/company.ts`.
- **Steps are grey after a run, not blue.** Blue means right, and nothing has been checked at that point.
- **On a phone the list replaces the net** until task 4.
- **Fonts** come from the npm packages `@fontsource/barlow` and `@fontsource/barlow-condensed`, served by the app itself.

## Task 2, whole story (22 December 2026)

- **Order of the last steps:** preview, confirm the rewind, then fix, then run again, as in SPEC.md. After the rewind there is no "undo", but the old branch is kept and "Start over" is always there. Change in `src/app/story.ts` and `src/app/panels/rewind.ts`.
- **Suspects are white, not red.** The film paints every suspect red. SPEC.md says red means wrong, without exception, and a suspect is not wrong yet. Change in `src/app/story.css`.
- **The search walks back** from the wrong result to the sources and checks every suspect, also after the wrong step was met. Only that proves it is the first one.
- **Sources count as cleared** in the numbers (9 of 10), but the app calls them "source" and never says that they were checked.
- **The place in the source** is found by trying: an input field counts if another value in it changes the result (`decides` in `src/companies/rules.ts`). This works for every rule without extra work.
- **One prepared fix** for the quote agent, by changing its instruction. An instruction stands for a fixed rule. Fixes are listed per company in `fixes` (`src/companies/order.ts`). Tasks 3 and 5 extend it.
- **What you approve is what is sent.** A held step shows a draft, and exactly this content is recorded. In the demo nothing is really sent, and the app says so.
- **Buttons in the panel do not react for 0.6 seconds after it changes,** so that a double click cannot confirm the next step unread. Change `SETTLE` in `src/app/screens/company.ts`.
- **"Everything is right again"** appears only after every step was checked once more and nothing waits.

## Task 3, break any step (22 December 2026)

- **Your own mistake goes into a company without a mistake.** With the quote mistake still inside, the search would often find that one first. Change `companyScreen(true)` in `src/app/main.ts`.
- **Breaking a step starts a new run with an empty log.** The run without the mistake is kept only to count which results came out different. Change `breakStep` in `src/app/story.ts`.
- **One mistake per run,** but it may cover several fields of the step. "Start over" gives the next try. Only the first wrong field is named, as the check in `src/companies/rules.ts` stops there.
- **The app suggests where to complain:** the last result that came out different. Any other result works too. The search never gets to know the change.
- **Limits:** numbers between minus and plus 1,000,000, texts up to 120 characters and never empty. Change `src/app/panels/break.ts`.
- **No rewind without a fix.** Until task 5 the preview of your own mistake ends there, instead of leading to an empty panel.

## Task 5, both fixes (23 December 2026)

- **The built-in check is the check that found the mistake.** It moves from the search to the place right behind the agent. No second set of rules. Change `write` in `src/core/postflight.ts`.
- **A stopped agent tries again, once.** Only stopping would leave everything after it without a result, and correcting by hand is not offered. If the second try is wrong too, it is stopped as well and the run ends there with an error.
- **In the demo the second try is always right,** because the agents follow fixed rules. A real model may fail again. Change `retry` where `src/app/story.ts` calls `rerun`.
- **A stopped result is in the log** as its own kind of entry, `stop`, with its content. It counts nowhere and no step can read it. Loading a log accepts this kind too.
- **"Until now" for your own mistake** reads "Whatever you read, write pieces 1200", because that is what the changed step really does.
- **Each step has its right instruction as a text** in `instructions` of its company. The rule in code decides, the text explains it. Tests make sure that none is missing, not that the words are right.
- **Two cards with a button each,** no selection first. Change `fixPanel` in `src/app/panels/rewind.ts`.

## Task 7, second company (22 December 2026)

- **The case:** a returned desk lamp. The mistake is the day from which 30 days count (order instead of delivery). The number itself is right, so only the policy text shows the mistake. Change `ruleWrong` in `src/companies/support.ts`.
- **After the deadline the customer gets a voucher, not a refusal.** So something wrong has really left the company, a payout and a reply. After the fix the voucher cannot be taken back, the app says so in the preview.
- **A refund rule with an unknown starting day counts zero days.** This only happens if a visitor types one. Change `startDay`.

## Task 8, own log (22 December 2026)

- **A broken file is refused, a log whose hashes do not fit is shown with a red note.** Looking into a changed log can be exactly what somebody needs. A log without hashes is shown too, with "Nobody can tell if it was changed". Change `findBreak` in `src/core/own-log.ts`.
- **No rules are applied, even if the step names are those of our own companies.** A foreign step called `quote` may mean something else. So the example log says "not sure" everywhere, as SPEC.md asks.
- **Sources are "not sure" too** and stay possible causes. In our own companies they count as cleared.
- **A step that ran more than once gets a number,** `quote (2)`. Every run is its own step, so a loop does not mix up results.
- **Limits:** 5 MB, 2000 entries, 60 steps in the map. Very large whole numbers are refused, because JavaScript would round them. Change `LIMIT` and `MAP_LIMIT`.
- **The file stays in the browser** and is not saved.
- **Entry numbers must grow but may have gaps.** The chain of hashes already shows whether an entry is missing.
