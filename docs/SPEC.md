# Postflight: first version

Everything really computes: real steps, real log, real search, real replay. The agents are plain functions with fixed rules, and the app says so: "Agents in this demo follow fixed rules. Recording, search and replay are real."

## How people arrive

A finished website with a film already exists for this project. Its "Get started" button will later open this app, so the first screen must feel like the next page of that website: same logo, colours, type and buttons, no second landing page.

1. **First screen:** a short line, "Sign in", "Create account", and a clearly visible "Try it without an account".
2. **After signing in:** straight to "Run the company", with saved runs beside it.
3. **While Supabase is not connected:** no sign-in form and no dead button. The first screen offers only the start without an account. Test both states, the connected one with a fake sign-in service.

The app will live in a subfolder or on a subdomain. Use relative paths only, and hash routes (`#/plant/...`), so a reload never gives a 404. The website itself is not part of this repository and stays untouched.

## The moment that matters

Within two minutes a visitor **breaks a step of their own choice and Postflight finds it**. The start screen leads there. The guided order story is the second way in.

## What the user can do

1. **Run the company.** Steps run visibly and the net builds itself from the log.
2. **Break something.** Choose any step that has a rule and change its result. Sources such as the catalogue cannot be checked because they have no inputs, and the app says that.
3. **"This looks wrong."** Click a result. "Possible causes" counts down for real, step by step.
4. **Step card.** What the agent read, what it wrote, what does not match, with the place in the source.
5. **Preview.** What goes back, what stays, what has already been sent. Nothing changes before the user confirms.
6. **Fix it**, in one of two ways: change the agent's instruction, or add a check that stops the next time. Correcting a result by hand is not offered in this version.
7. **Run again.** Only dependent steps run. Anything that leaves the company waits for approval. Then before and after side by side.
8. **Log.** All entries readable, with "Check that nothing was changed".
9. **Load your own log**, in the format of `kern/example-log.jsonl`. Without rules a step is "not sure". Foreign logs cannot be replayed, and the app says that.

## How finding works

1. Everything the wrong result builds on is suspect, everything else is ruled out at once.
2. Each suspect is checked **only against its own inputs**, not against the truth. Correct work on wrong inputs counts as "did its job".
3. The first step whose result does not follow from its inputs is the cause.
4. A step that cannot be checked is "not sure", never silently cleared.

Connections come from what a step really read, not from a drawn process. The log is append-only, each entry carries the hash of the one before. Rewinding creates a new branch, nothing is deleted. A step that gives the same result as before lets its followers be reused.

## Two companies

**Order (exists).** A customer orders 12 boxes, the catalogue says 10 pieces per box, the quote agent writes 12 pieces. These values must come out, computed and never written into the code:

| | |
|---|---|
| Steps | 19 |
| Suspects when the delivery looks wrong | 10, of which 9 are cleared |
| Cause | `quote`, field `pieces`: expected 120, found 12 |
| Affected, cause included | 12 |
| Never touched | 7 |
| Run again, everything approved | 11 |
| Reused | 1 |
| Already sent | 2 |

**Second case (new).** Same quality, a different field, 12 to 20 steps. Default: customer support, where a refund rule is read wrongly. The mistake must be ordinary, easy to understand and visible only in the sources. Own rules, own tests, own expected values.

## Prepared for real AI agents

Not active, there is no key yet. Build the interface so that a step can be a plain function or a model call, and a check can be a rule or a model. Add a Supabase Edge Function that holds the key, with a limit per visitor and per day. Without a key the app stays on fixed rules. A recorded run is always labelled "recorded run". Look up current model names and request formats on docs.claude.com. Test with mocked answers and list it as "never run against the real API".

## Look

- **The net is large, details sit beside it.** Dark map, departments as areas, agents as pills, files as small dots. Take the drawing style from `website-quelle/src/net.js` and draw real data with it. A click opens the step card.
- Black `#0c1018`, ink `#10131c`, blue `#2355ff` (on black `#2f62ff`), red `#ff4526`, grey text `#596275`, line `#dde2eb`, light area `#f1f4f8`. **Blue means right, red means wrong**, without exception.
- Barlow Condensed 600 for headings, Barlow for text.
- Short, confident, simple English.
- Avoid: much text, many boxes, long pages, large empty areas, the same animation twice, drama, planes or sky, controls that do not look clickable.

## Finished when

- all nine tests of `kern/test.mjs` pass for the core of the app
- the values above are computed and shown
- a self-made mistake is found in every step that can be checked, in both companies. Test all of them automatically
- after rerunning, every step matches a run without any mistake
- nothing is rewound or sent without confirmation
- a reload keeps everything, and the user can start over
- it is usable on a phone and the console shows no errors
