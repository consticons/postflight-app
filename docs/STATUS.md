# Status

## Done

- 22 December 2026, trial run before the first task: nine core tests pass, Chromium takes screenshots through Playwright, PostgreSQL 16 starts, and `supabase start` loads its images and runs (start `dockerd` first, the first start takes about two minutes).
- **Task 1, base.** Vite, TypeScript, lock file, `npm run build`. Typed core in `src/core/`, checked without browser types so that no interface code gets in. The nine tests are unchanged, one more computes every value of the order case in SPEC.md. First screen and a real run of the order case, with one Playwright test at 1440 x 900 and 390 x 844. A reviewer who did not write it compared the typed core with the original (3622 calls, no difference in results or logs) and clicked through the app. Its findings are fixed and were checked again, except two last small ones in the error case of a run, which only the author checked.
- **Task 2, whole story with the order case.** Run, "This looks wrong", search with a real countdown (10 to 1), step card with the place in the email, preview (12 back, 7 stay, 2 already sent), rewind after a yes, change the instruction, run again (11 ran, 1 reused), approve the two steps that leave the company, before and after. All values come from the core. Unit tests cover the whole story, a second mistake, missing checks and failing steps. Browser tests click through it at 1440 x 900 and 390 x 844 without console errors. A reviewer who did not write it clicked through it and found six points, among them a double click that skipped the preview. All six are fixed and were checked again by a second reviewer, who also ran 1230 random stories with one to four wrong steps: every one ended like a run without a mistake. That review found three smaller points that need more than one mistake. They are fixed and have unit tests or a clearer text, but only the author checked those.
- **Task 7, first part: the second company.** `src/companies/support.ts`, customer support with 18 steps. The policy counts 30 days from delivery, the policy agent counts from the order, so the customer gets a voucher instead of money. Search from `reply`: 13 suspects, 12 cleared, cause `rule`, field `countFrom`. 9 steps go back, 9 stay, 2 already sent, 8 run again, 1 reused. Unit tests write out every result by hand, try other sources, and break every field of every step that has a rule. A reviewer who did not write it checked it against SPEC.md and tried odd values, a second one checked the fixes. The last test additions were checked only by the author. **It is not in the interface yet.** The author only clicked through it in an uncommitted copy of the app at both sizes, without console errors.
- **Task 8, load your own log.** Route `#/log`, linked from the first screen. `src/core/own-log.ts` reads the format of `kern/example-log.jsonl` (and writes it, `logText`), refuses what it cannot read with the line number, and compares every hash. The screen shows the map, the steps, what a result builds on and what was built on it. Every step is "not sure", nothing can be run again, and the app says both. Connections follow the entry number in `reads`, so steps that ran many times and logs with rewinds work. A reviewer who did not write it compared about 1500 random logs with an own calculation and clicked through both sizes. Its findings are fixed, except those listed below. A second reviewer checked the fixes and found three more gaps in the hash check. These are fixed too, but only the author checked them, with the random test the second reviewer had written (1800 changed logs, no difference).

## Open

Tasks 3 to 12 in TASKS.md. To know before building on it:

- `src/app/story.ts` holds the state of a visit and knows no screen. `src/app/panels/` has one file per panel. `src/app/net.ts` draws the net (`show`, `paint`, `look` and the click), `src/app/netlayout.ts` finds the places, `src/app/netsize.ts` holds the sizes. `src/companies/company.ts` says what a company has to bring.
- Only `quote` has a prepared fix. A mistake in another step is found, but its fix panel is empty (tasks 3 and 5).
- A reload starts from the beginning (task 6).
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are not read yet. The first screen always shows the state without Supabase (task 9).
- Task 7, second part: a way to choose the company. `src/app/screens/company.ts` always uses `orderCompany()`, `supportCompany()` has the same shape. It needs its own route or button and a browser test.
- Task 8: a loaded log is gone after a reload (belongs to the storage of tasks 6 and 9). Logs with more than 60 steps, or with names too long for the map, are shown as a list only. The hash rule of the core gives the text `"12"` and the number `12` the same hash, so exactly this kind of change is not noticed. Dropping an unreadable file on an open log closes that log.

## Not verified

- Task 8 with a log from a real foreign system, and dragging a file from a real desktop (tests simulate the drop).
- Other browsers than Chromium, a real phone, screen readers, and speed.
- The workflow "Publish test version" has never run.
