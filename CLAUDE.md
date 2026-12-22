# Postflight

Postflight is for companies where several AI agents work together. When one agent makes a small mistake, the next ones build on it. Postflight walks back to the first wrong step, lets you fix it, and runs only what built on it again. "Rewind your agent."

Read `docs/SPEC.md` before you start and `docs/TASKS.md` for the order of work. `docs/CONCEPT.md` explains the idea and the maths (German). Look at the stills in `film-bilder/` before you design a screen. Stack: Vite and TypeScript, no UI framework, Supabase. The core is its own module without any interface code.

## How to work in this repository

**Work without a human.** Nobody answers questions overnight.
- Never ask a question and wait. Take the simplest sensible option that can be undone, and write it to `docs/DECISIONS.md`: what was open, what you chose, how to change it.
- If something needs a login, a key or an approval, write it to `docs/BLOCKED.md`, build everything around it, and go on with the next task.
- Give up on a problem after three different attempts. Record it and move on.

**Branches.** `claude/night` is the integration branch. Create it from `main` if it does not exist.
- Start every piece of work from the latest `claude/night`, on a branch named `claude/<topic>`.
- When build and tests pass, merge it into `claude/night` yourself and push. Do not open pull requests that wait for review.
- Never push to `main`, never force-push, never delete branches.
- Commit and push after every finished step. A paused machine can lose unpushed work.

**Definition of done for every task**
1. `npm run build` and `npm test` pass.
2. The changed flow was clicked through in a real browser (Playwright, Chromium) at 1440 × 900 and 390 × 844, with no console errors. Look for a preinstalled Chromium in `/opt/pw-browsers` before you download one. Without a graphics card WebGL runs in software: do not judge speed from it, list speed as not verified.
3. Screenshots were opened and looked at. Nothing overlaps, nothing is cut off.
4. A different thread or subagent than the author checked it against `docs/SPEC.md`.

**Never**
- publish or deploy, start the workflow "Publish test version", enable GitHub Pages, or touch the repository `constantinottner.com`
- create accounts, buy anything, send messages to anyone
- commit keys, tokens or passwords. This repository is public. `.env.example` holds names only.
- invent customers, numbers, reviews or accuracy figures

**Reports.** Keep `docs/STATUS.md` current: done, open, not verified. At the end write `docs/MORNING.md`, in German and in plain words: what works, how to try it, what does not work, the assumptions that were made, and what Constantin should decide next.

## Accounts and storage (Supabase)

- Supabase is added later. The app must run fully without it. Read `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. If either is missing, hide sign-in and save in the browser (IndexedDB).
- An account is only needed to save to the cloud. Everything else works without one.
- Keep all storage behind one module with two implementations, `local` and `supabase`, and one shared test suite.
- Sign-in by email and password, with sign-up, confirmation, password reset and sign-out.
- Schema as SQL files in `supabase/migrations/`. Row level security on every table: people see only their own rows. Test the policies against a real Postgres. Try `supabase start` first. If its images cannot be pulled, use the installed PostgreSQL 16 with a small stand-in for `auth.uid()`, and say so in `docs/STATUS.md`.
- Write `docs/SETUP_SUPABASE.md` in German: every click from an empty Supabase project to a working sign-in.
