# Status

## Done

- 22 December 2026, trial run before the first task: nine core tests pass, Chromium takes screenshots through Playwright, PostgreSQL 16 starts, and `supabase start` loads its images and runs (start `dockerd` first, the first start takes about two minutes).
- **Task 1, base.** Vite, TypeScript, lock file, `npm run build`. Typed core in `src/core/`, checked without browser types so that no interface code gets in. The nine tests are unchanged, one more computes every value of the order case in SPEC.md. First screen and a real run of the order case, with one Playwright test at 1440 x 900 and 390 x 844. A reviewer who did not write it compared the typed core with the original (3622 calls, no difference in results or logs) and clicked through the app. Its findings are fixed and were checked again, except two last small ones in the error case of a run, which only the author checked.

## Open

Tasks 2 to 12 in TASKS.md. The app cannot yet search, show a step card, fix or run again. The core can.

To know before building on the core:

- `rerun` always runs the fixed step again and does not keep the fix. Approving held steps later (task 2) and changing an instruction (task 5) need a small addition there.
- `find` returns when it is finished. The countdown (task 2) needs its progress step by step.
- `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` are not read yet. The first screen always shows the state without Supabase (task 9).

## Not verified

- Other browsers than Chromium, and a real phone.
- The workflow "Publish test version" has never run.
