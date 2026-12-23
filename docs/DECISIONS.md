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
- **No rewind without a fix.** If a step has no prepared fix, the preview ends there, instead of leading to an empty panel. Since task 5 every step with a rule has one.

## Task 4, the net (22 December 2026)

- **What is a pill, what is a dot:** every piece of work by an agent is a pill with the name of the agent, the file it wrote is the small dot below. Lines start at the file and end at the agent that read it. Sources have no agent at work, so they are only a dot. An agent that worked three times (Finance agent) has three pills, because each can be right or wrong on its own.
- **Departments** are not in the log. Every company brings a list from agent to department (`departments` in `src/companies/order.ts`). An agent without one stands on the open map, so a foreign log can be drawn too.
- **The places are computed** in the browser from the log and the size of the window (`src/app/netlayout.ts`), not drawn by hand. The same log and size always give the same map. To change the look of the arrangement: the weights in `behind`, `clash`, `stretch` and `borders`.
- **The way back** from the complaint to the cause is a strong white line, as in the film. It is the shortest way along what was really read.
- **On a phone** the whole map stands above the list. When the panel is about one step, or asks for a yes, the map shrinks to a strip around that step, so that the panel can be read. The words "did its job" are left out on small maps, the colour and the panel say it. Change `near` in `src/app/screens/company.ts`.
- **The places are found in the background** (`src/app/networker.ts`), so that the page does not stop. If it is too tight, everything gets a little smaller until nothing overlaps and no line runs behind the pill of a step it has nothing to do with. On screens narrower than 1100 pixels the first screen has no picture and does not compute one.
- **Own logs use the same map,** without departments. Long names are cut after 21 characters in the map, the card shows them in full. Logs with more than 60 steps (40 on a phone) are shown in parts, see "Large own logs".
- **No dots that travel along the lines all the time,** as in the film. Lines draw themselves once when a step runs. Reason: SPEC.md asks for no drama and not the same animation twice.

## Task 5, both fixes (23 December 2026)

- **The built-in check is the check that found the mistake.** It moves from the search to the place right behind the agent. No second set of rules. Change `write` in `src/core/postflight.ts`.
- **A stopped agent tries again, once.** Only stopping would leave everything after it without a result, and correcting by hand is not offered. If the second try is wrong too, it is stopped as well and the run ends there with an error.
- **In the demo the second try is always right,** because the agents follow fixed rules. A real model may fail again. Change `retry` where `src/app/story.ts` calls `rerun`.
- **A stopped result is in the log** as its own kind of entry, `stop`, with its content. It counts nowhere and no step can read it. Loading a log accepts this kind too.
- **"Until now" for your own mistake** reads "Whatever you read, write pieces 1200", because that is what the changed step really does.
- **Each step has its right instruction as a text** in `instructions` of its company. The rule in code decides, the text explains it. Tests make sure that none is missing, not that the words are right.
- **Two cards with a button each,** no selection first. Change `fixPanel` in `src/app/panels/rewind.ts`.

## Task 6, log, tamper check, reload (23 December 2026)

- **The saved visit is the real log,** its results and the state of the screen, not a list of clicks to repeat. So the check has something real to find, and a later AI agent is not asked twice. Change `save` and `restore` in `src/app/story.ts`.
- **An action is saved as a whole, once it is finished.** A reload in the middle of a run, a search or an approval goes back to before it. In the demo nothing is really sent. Before real agents send anything (task 10), an approval has to be saved before it goes out.
- **One saved visit per screen:** the guided story and your own mistake for each company, and your own log. "Start over" and "Load another" delete theirs, without asking. With two tabs on the same screen, the last action wins.
- **Each save stands behind its own hash.** If the log was changed, the visit still opens, with a note that stays. If something else was changed, for example a draft that waits for a yes, the check could not show it, so the visit is not opened. One that cannot be read any more is dropped, the app says so and starts a new run. Raise `VERSION` in `src/app/story.ts` when the saved shape or the rules of a company change.
- **`12` and `"12"` have different hashes now.** This belongs to the tamper check, and the core itself also mixed the two up when it stored them. Text is hashed as JSON, with its quotation marks. Logs whose results are records, like the example, keep their hashes. A foreign log that hashed a plain text result without quotation marks would now be shown as changed. Change `sha` in `src/core/hash.ts`.
- **What the check cannot see:** entries missing at the end, and somebody who computes every later hash again. That would need a hash kept outside the browser. The app says the first of the two.
- **Storage** is `src/storage/`: `store.ts` says what a store can do (get, put, remove), `local.ts` is the one for the browser, `index.ts` chooses. `tests/unit/store-suite.ts` is the shared test suite, ready for the second one. New development package: `fake-indexeddb`, for these tests only.

## Task 7, second company (22 December 2026)

- **The case:** a returned desk lamp. The mistake is the day from which 30 days count (order instead of delivery). The number itself is right, so only the policy text shows the mistake. Change `ruleWrong` in `src/companies/support.ts`.
- **After the deadline the customer gets a voucher, not a refusal.** So something wrong has really left the company, a payout and a reply. After the fix the voucher cannot be taken back, the app says so in the preview.
- **The company is chosen before the run, in the panel beside the map,** not on the first screen, so that the way to the first own mistake stays short. Orders is the default. To change: the order in `src/companies/index.ts`, or link `#/break/support` from `src/app/screens/start.ts`. During a run there is no switch, "Start over" leads back to it.
- **A refund rule with an unknown starting day counts zero days.** This only happens if a visitor types one. Change `startDay`.

## Task 8, own log (22 December 2026)

- **A broken file is refused, a log whose hashes do not fit is shown with a red note.** Looking into a changed log can be exactly what somebody needs. A log without hashes is shown too, with "Nobody can tell if it was changed". Change `findBreak` in `src/core/own-log.ts`.
- **No rules are applied, even if the step names are those of our own companies.** A foreign step called `quote` may mean something else. So the example log says "not sure" everywhere, as SPEC.md asks.
- **Sources are "not sure" too** and stay possible causes. In our own companies they count as cleared.
- **A step that ran more than once gets a number,** `quote (2)`. Every run is its own step, so a loop does not mix up results.
- **Limits:** 5 MB, 2000 entries, 60 steps in the map. Very large whole numbers are refused, because JavaScript would round them. Change `LIMIT` and `mapLimit`.
- **The file stays in the browser.** Since task 6 it is saved there until another one is loaded.
- **Entry numbers must grow but may have gaps.** The chain of hashes already shows whether an entry is missing.

## Task 10, prepared AI agents (23 December 2026)

- **Model:** `claude-opus-5-6` with effort `low`, because the steps are small. To change: the secret `AI_MODEL`, or `MODEL` in `supabase/functions/agent/model.ts`. If a safety filter declines by mistake, the API may let another model answer (`fallbacks`).
- **The browser never sends an instruction,** only the name of a step and what it read. Results that visitors change do reach the model as data, up to 300 characters.
- **Rules still check the results of a model.** They are certain and free. Only the two sentences (`confirmation`, `reply`) are checked by the model, because they can be right in many ways. Change `SENTENCES` in `src/ai/jobs.ts`.
- **On its second try the model hears which field is wrong,** not what would be right.
- **Limits:** 80 calls per visitor and 100 in total per day (UTC), set by two secrets. A visitor is a signed hash of the address that changes daily. People behind one connection share a limit. If nobody can count, nobody is asked.
- **The function is open without an account,** as the app is. The limits protect it, together with a spending limit at Anthropic.
- **A failing agent can be replaced by the fixed rule** of its step. This is not correcting by hand: the visitor types nothing. The screen and the log name it.
- **If a model gets a step wrong again,** the next fix is a reminder in its instruction, and after that the fixed rule. Change `later` in `src/ai/company.ts`.
- **Drafts are checked before anybody approves them.** With doubts the button says "Approve ... anyway".
- **Addresses:** `#/run/ai` and `#/break/ai`, offered only if the function says that it has a key.
- **`npm run check:ai` measures the uploaded function** (`scripts/`). It asks before it spends anything, and it only makes a call if even the dearest possible outcome of it stays below 2 dollars in total. Change `budget` in `scripts/check-ai.ts`. The prices stand in `scripts/ai-run.ts` and have to be kept up by hand.
- **The function says which model it asks and how many tokens an answer used.** Anybody can read that. It gives nothing away about the key or about other visitors.
- **New development package:** `@anthropic-ai/sdk`, only for the function and its tests. It is not in the app.

## Task 9, accounts and saving (23 December 2026)

- **Only saved runs go to the account. The open visit always stays in the browser.** That is quick and works without a network. Change `store` and `runs` in `src/storage/index.ts`.
- **"Save" makes a copy, every time a new one.** Nothing saved is ever overwritten. Opening a run opens a copy of it, and asks first if another run is open on that screen.
- **Whoever signs out leaves no open run behind.** Other tabs start again. The same happens when a session ends in another way, so an unsaved run is lost then. Runs saved in the browser without an account stay, and can be moved to an account. Change `src/account/index.ts`.
- **What was open before signing in stays open,** so that somebody can try first and create an account to save it.
- **Links in emails work in another browser too** (the "implicit" way of Supabase). The other way, PKCE, is stricter but only works in the browser that asked. The tokens stand in the address for a moment and are removed at once. Change `flowType` in `src/account/supabase.ts`.
- **Limits:** 100 runs per account, 1 MB each, passwords from 8 characters. Change the SQL file with a new migration, `CLOUD_LIMIT` in `src/storage/supabase.ts` and `SHORTEST` in `src/app/screens/account.ts`.
- **Own logs are not saved to the account,** because the app promises that the file stays in the browser.
- **After signing in** people go back to the company they came from, otherwise to `#/break`.
- **A secret key in `VITE_SUPABASE_PUBLISHABLE_KEY` stops the build,** see `vite.config.ts`.
- **New package:** `@supabase/supabase-js`. It is loaded only when Supabase is connected.

## Independent review (23 December 2026)

- **A removal is noted in `localStorage` before IndexedDB does it.** A page that is left stops what it has not finished writing. The next page finishes the removal before it reads anything, except for what was saved after it. Change `removals` in `src/storage/local.ts`.
- **An email address goes along from form to form as soon as it is typed,** not only after it was sent. It stays in memory only and is forgotten after signing out. Change `typed` in `src/app/screens/account.ts`.

## Task 11, phone, errors, wording (23 December 2026)

- **Before the first run the map shows who works in the company,** dim and without lines. The lines still come from the log, one by one, while it runs. So the large area is not empty, and the map is ready when somebody presses "Run the company". Change `.net .off` in `src/app/story.css` and `map.update` in `src/app/screens/company.ts`.
- **On a phone the map is a strip as soon as there is one thing to do next,** now also after a run with a complaint or with your own mistake, and while a model works. The full map stands there while you choose a step to break, during the search and at the end. Change `near` in `src/app/screens/company.ts`.
- **Larger letters on the phone map, without the pin in the pills.** The pin took the room the letters needed. The names are now about 13 pixels in size and the files about 12 (before about 11 and 9 to 10), and the map is 660 to 800 pixels high instead of 552 to 600. Change `type`, `PHONE` and `PHONE_SPACE` in `src/app/netsize.ts`.
- **A line may meet a pill beside its middle,** so that it passes more of the words below. A line that still crosses a word is interrupted around it. Change `aim` in `src/app/netlayout.ts`.
- **Two tabs:** a removal takes only what was there when somebody asked for it. What another tab saved later, or in the same millisecond, stays. A time more than a second in the future comes from a wrong clock and does not count. Change `removeUntil` in `src/storage/local.ts`.
- **"Start over" no longer waits for a save that is still under way.** It drops it. Change `clear` in `src/app/keep.ts`.
- **A run with real AI agents can be left at any time** with "Start over", also the first one, because a model may hang. A run on fixed rules is over after a few seconds and has no such button. Change `running` in `src/app/screens/company.ts`.
- **A reload while a model works is not a failure of the agent.** Solved in another way in task 12, see there.

## Task 12, last polish (23 December 2026)

- **A call that stops because the page is being left is not a failure.** The app keeps quiet for up to a minute and then asks the agent again, which counts as another call. If a reload takes even longer, a failure is kept back for three seconds, because calls stop only when the new page has arrived. So after somebody has once asked to leave and stayed, real failures are told three seconds later. Change `departure` in `src/ai/call.ts` and the minute in `src/app/agents.ts`.
- **On large screens the panel, the buttons and the texts grow,** as on the website: by 1.2 from 1800 pixels, 1.4 from 2200, 1.6 from 2500, and only if the window is high enough. Steps instead of a smooth growth, because CSS cannot turn a width into a factor everywhere yet. Change `src/app/sizes.css`.
- **Small phones and phones held sideways** get a lower header, a lower strip of the map and tighter buttons, in the same file.
- **The publish workflow uses the current versions** of the actions of GitHub. Node 20, on which the old ones ran, was switched off there in September 2026. The workflow has still never run. Change `.github/workflows/publish.yml`.
- **A published test version has no accounts,** because the workflow does not know the two values for Supabase. That is on purpose for now. To change: store them as variables of the repository and pass them to `npm run build` with `env`.
- **On low windows the strip of the map gives way** while somebody chooses a fix or approves something. The button of a fix stays in sight over its text, because a fix can be undone with "Start over". "Approve" never covers what would go out. Change `src/app/sizes.css`.
- **A step on the map may turn round:** the dot of a file stands right of its name, or the name of a source above its dot, if fewer lines then run through letters. Change `spell` in `src/app/netlayout.ts`.

## What a visitor notices (23 December 2026)

- **The first wrong field stays the cause, the others are listed below it** in smaller letters. The places marked in the sources still belong to the first one. Change `follows` in `src/companies/rules.ts` and `stepCard` in `src/app/panels/card.ts`.
- **Typed values stay in memory only,** until the mistake is made or the page is left. Change `typed` in `src/app/panels/break.ts`.
- **Renaming saves the run again under its new name,** so it gets a new time and moves to the top. This needs no change in the database. To keep the old time, give the store its own `rename` and let the trigger leave `saved_at` alone when only the title changes. Change `src/app/panels/saved.ts`.
- **The check of the log offers "Show entry 8"** instead of jumping there, because the reason stands at the top. Change `src/app/panels/log.ts`.
- **The map waits for the letters of the title,** 1.5 seconds at most, so that it looks the same after every reload. Change `letters` in `src/app/netmap.ts`.
- **Deleting an account asks for the password again** and signs in with it first, because the computer may stand open. Runs saved in the browser stay, as after signing out. Change `deleteAccount` in `src/account/supabase.ts`.
- **The sign-in for a deletion is a second one that is kept nowhere,** so it never replaces the sign-in of somebody else in another tab. At every start the app asks once whether the account still exists (`deleted` in `src/account/supabase.ts`). No answer counts as yes.
- **Large own logs: the map shows a part,** the step somebody looks at and what it builds on, the nearest first, at most 36 steps (20 on a phone). The panel says so. What was built on the step later is only in the panel. Change `partOf` in `src/app/screens/own-log.ts`.

## Words of the first visit

- **Open:** two people without any knowledge of the app (played by subagents) read "goes back" as goods or money being returned, and did not see that the example already holds a mistake.
- **Chosen:** the app says "undone" for what a rewind takes away, "Rewind" stays the name of the action. Before a run the title is "Pick a company." and one sentence says what will happen. After a mistake of your own the changed results stand first in the list. Step names, "source" and "did its job" stay, because SPEC.md and the film use them.
- **To change it:** `title` in `src/app/screens/company.ts`, `src/app/panels/rewind.ts`, `src/app/panels/steps.ts`.

## The map, second round (23 December 2026)

- **A line below the map says what the looks mean right now,** at most four words that fit the moment. On strips lower than 170 pixels it is left out. Change `keyOf` in `src/app/net.ts` and `ROOM` in `src/app/netmap.ts`.
- **Before a rewind the lines from the cause on are red,** because they carry the mistake on. A result at the end of such a line can still come out the same when it runs again. Change `lineLook` in `src/app/net.ts`.
- **The size the last map was made for is kept in `sessionStorage`,** not behind the storage module: two numbers for this tab, nothing of the visitor. So a reload shows the same map if the window has changed only a little. Change `lastSize` in `src/app/netmap.ts`.
- **A map nobody waits for any more is stopped** in the middle, one that is still wanted keeps its place in the queue. Change `src/app/netplan.ts`.

## Showing the repository (23 December 2026)

- **`main` holds the finished state,** taken over from `claude/night` without rewriting anything. Before, visitors saw only the starting material. New work still begins on `claude/night`.
- **The demo as one file.** `npm run build:demo` puts the whole app into `dist-demo/Postflight-Demo.html`, which opens with a double click, without Node, server or internet. The file is not in the repository, because it would be out of date after the next change. It never contains accounts, whatever `.env` says. Change `scripts/demo-file.ts`.
- **The morning report is no longer in the repository.** It was a personal note, everything in it that matters to others stands in `docs/STATUS.md`. The old version is in the history.
