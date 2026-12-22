# Postflight

**Rewind your agent.** When one AI agent makes a small mistake, others build on it. Postflight walks back to the first wrong step and runs only what built on it again.

**Status:** in development. The app records a run of the order case. Search, fix and replay work in the core and get their screens next.

```
npm ci
npm run dev            # open the app
npm test               # core and companies, a few seconds
npm run test:browser   # builds, then clicks through in Chromium, desktop and phone
npm run build          # checks types, writes dist/
```

Needs Node 22.18 or newer.

| Folder | What is in it |
|---|---|
| `src/core/` | record, connect, find, rewind, run again. No interface code |
| `src/companies/` | the steps and rules of each company |
| `src/app/` | the interface: router, screens, net, styles |
| `tests/` | unit tests and browser tests |
| `kern/` | the nine tests of the core and the example log |
| `website-quelle/` | source of the existing concept website, kept as reference |
| `film-bilder/` | stills of the demo film, kept as reference |
| `docs/` | specification, tasks, status |
