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
