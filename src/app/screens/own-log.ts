import exampleUrl from '../../../kern/example-log.jsonl?url';
import { type Json, LIMIT, LogError, type OwnLog, readLog } from '../../core/index.ts';
import '../own-log.css';
import { el } from '../dom.ts';
import { keep } from '../keep.ts';
import { netMap, small } from '../netmap.ts';
import { button, fields, type Panel } from '../panels/panel.ts';
import type { Screen } from '../router.ts';
import type { Look } from '../story.ts';
import { count, resultText, stepName } from '../text.ts';

/** With more steps than this the map cannot be read any more, on a small screen even sooner. Then it shows a part. */
const mapLimit = (): number => (small.matches ? 40 : 60);
/** How many steps such a part has at most. */
const partLimit = (): number => (small.matches ? 20 : 36);
const SOON = 500;
const PRIVATE = 'Your file stays in this browser, until you load another one.';
const UNSAVED = 'Your file stays in this browser. It cannot be saved here, so a reload closes it.';

const cut = (text: string, length = 160): string => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

/** Real agents write long texts. The card shows the beginning and opens the rest on request. */
function content(result: Json | undefined): HTMLElement {
  const text = resultText(result), start = cut(text, 400);
  if (!text.trim()) return el('p', { class: 'long' }, 'empty');
  if (start === text) return fields(result);
  const more = el('button', { type: 'button', class: 'more' }, 'Show all'), box = el('p', { class: 'long' }, start, ' ', more);
  more.addEventListener('click', () => {
    const all = fields(result);
    all.tabIndex = -1;
    box.replaceWith(all);
    all.focus({ preventScroll: true });
  });
  return box;
}

const names = (steps: string[]): string =>
  steps.slice(0, 5).map(stepName).join(', ') + (steps.length > 5 ? ` and ${steps.length - 5} more` : '');

/** What the visitor looks at. `complaint` is the result that looks wrong, `suspects` is what it builds on. */
interface View { log: OwnLog; open?: string; complaint?: string; suspects: string[] }
type Go = (change: Partial<View>) => void;

const entryOf = ({ log }: View, step: string) => log.steps.find(entry => entry.step === step)!;
const output = ({ log }: View, step: string): Json | undefined => log.flight.output(step);

function proof({ broken }: OwnLog): HTMLElement {
  const [kind, title, text] = !broken ? ['right', 'The hashes fit.', 'Every entry fits the one before it. A missing end would not show.']
    : broken.missing ? ['', 'Nobody can tell if it was changed.', `Line ${broken.line}: ${broken.why}`]
      : ['wrong', 'The hashes do not fit.', `Line ${broken.line}: ${broken.why}`];
  return el('div', { class: `proof ${kind}` }, el('h2', {}, title), el('p', {}, text));
}

const rows = (go: Go, steps: string[], label: string, detail: (step: string) => Node[]): HTMLElement =>
  el('ol', { class: 'steps', 'aria-label': label }, ...steps.map(step => {
    const row = el('button', { type: 'button' }, el('b', {}, stepName(step)), ...detail(step));
    row.addEventListener('click', () => go({ open: step }));
    return el('li', {}, row);
  }));

function allSteps(view: View, go: Go): Panel {
  const { log } = view;
  return {
    body: [
      proof(log),
      el('p', { class: 'hint' }, 'Postflight has no rules for these steps, so each one is “not sure”. '
        + 'It cannot run them again, because the log holds results, not agents.'),
      el('p', { class: 'hint next' }, 'Open a result that looks wrong to you.'),
      ...(log.rewinds ? [el('p', { class: 'hint next' }, `${count(log.rewinds, 'rewind')} in this log. A step that ran again has a number.`)] : []),
      ...(log.stops ? [el('p', { class: 'hint next' }, `A check stopped ${count(log.stops, 'result')} in this log. Nothing was built on ${log.stops === 1 ? 'it' : 'them'}.`)] : []),
      rows(go, log.steps.map(({ step }) => step), 'Steps', step => [
        el('span', { class: 'agent' }, entryOf(view, step).agent),
        el('span', { class: 'result' }, cut(resultText(output(view, step))).trim() || 'empty'),
      ]),
    ],
  };
}

function oneStep(view: View, go: Go): Panel {
  const step = view.open!, { agent, reads } = entryOf(view, step), { affected, alreadySent } = view.log.flight.plan(step);
  const later = affected.filter(other => other !== step);
  const back = button('Back', () => go({ open: undefined }), 'quiet');
  const row = (kind: string, title: string, state: string, from: string) => el('div', { class: `row ${kind}` },
    el('b', {}, title), el('span', { class: 'state' }, state), content(output(view, from)));
  return {
    body: [
      el('article', { class: 'card' },
        el('h2', {}, reads.length ? `What the ${agent} did` : `${stepName(step)}, a source`),
        ...reads.map(read => row('', `Read the ${read.step}`, '', read.step)),
        row('wrote', reads.length ? `Wrote the ${step}` : 'What it says', 'not sure', step)),
      el('p', { class: 'hint' }, later.length ? `${count(later.length, 'later step')} built on it: ${names(later)}.` : 'No later step built on it.'),
      ...(alreadySent.length ? [el('p', { class: 'hint next' }, `Already left the company: ${names(alreadySent)}.`)] : []),
      ...(reads.length ? [] : [el('p', { class: 'hint next' }, 'This is a source. It has no inputs, so there is nothing to check it against.')]),
    ],
    actions: [back, ...(reads.length && step !== view.complaint ? [button('This looks wrong', () =>
      go({ open: undefined, complaint: step, suspects: view.log.flight.suspects(step) }))] : [])],
  };
}

function causes(view: View, go: Go): Panel {
  const { complaint, suspects, log } = view;
  return {
    body: [
      el('p', { class: 'hint' }, `${stepName(complaint!)} builds on these steps. ${count(log.steps.length - suspects.length, 'other step')} cannot be the cause.`),
      el('p', { class: 'hint next' }, 'Without rules Postflight cannot say which one is wrong. Open a step and compare what it read with what it wrote.'),
      rows(go, [...suspects].reverse(), 'Possible causes', () => [el('span', { class: 'agent' }, 'not sure')]),
    ],
    actions: [button('Back', () => go({ complaint: undefined, suspects: [] }), 'quiet')],
  };
}

const look = ({ complaint, suspects }: View, step: string): Look => !complaint ? { mark: 'plain' }
  : suspects.includes(step) ? { mark: 'unsure', label: 'not sure' } : { mark: 'out' };

/** What the map shows of a log. `of` is the step it is about, if the whole log is too large, and `missing` what it leaves out. */
interface Part { steps: OwnLog['steps']; of?: string; missing: number }

/** A large log is shown around the step somebody looks at: what it builds on, the nearest first. */
function partOf({ log, open, complaint, suspects }: View): Part {
  if (log.steps.length <= mapLimit()) return { steps: log.steps, missing: 0 };
  const around = (of: string): Part => {
    const by = new Map(log.steps.map(entry => [entry.step, entry])), near = new Set([of]);
    for (const step of near) for (const read of by.get(step)!.reads) if (near.size < partLimit()) near.add(read.step);
    const steps = log.steps.filter(({ step }) => near.has(step)).map(entry => ({ ...entry, reads: entry.reads.filter(({ step }) => near.has(step)) }));
    return { steps, of, missing: log.flight.suspects(of).length - near.size };
  };
  const wrong = complaint && suspects.length ? around(complaint) : undefined;
  if (wrong && (!open || wrong.steps.some(({ step }) => step === open))) return wrong;
  return open ? around(open) : { steps: [], missing: 0 };
}

/** Where the visitor is in a log. Saved apart from the log, because that may be large. */
type Place = Pick<View, 'open' | 'complaint'>;

const placeIn = (text = '{}'): Place => {
  try { return JSON.parse(text) as Place; } catch { return {}; }
};

/** The map with the details beside it. */
function drawLog(log: OwnLog, before: Place, onMove: (place: Place) => void, honest: HTMLElement, another: () => void, signal: AbortSignal): HTMLElement {
  const heading = el('h1', { tabindex: '-1' }), status = el('p', { class: 'count', role: 'status' });
  const body = el('div', { class: 'body' }), actions = el('div', { class: 'actions' });
  const side = el('section', { class: 'side', 'aria-label': 'Details', tabindex: '-1' }, body, actions);
  const known = (step?: string) => (log.steps.some(entry => entry.step === step) ? step : undefined);
  const complaint = known(before.complaint);
  let view: View = { log, open: known(before.open), complaint, suspects: complaint ? log.flight.suspects(complaint) : [] }, listTop = 0;

  const map = netMap({
    empty: `This log has ${count(log.steps.length, 'step')}, too many for one map. Open a step, and the map shows what it builds on.`,
    crowded: 'These steps do not fit on the map. They are in the list.', signal, onPick: step => go({ open: step }),
  });

  const go: Go = change => {
    const top = body.scrollTop || scrollY, opening = !view.open && !!change.open;
    if (opening) listTop = top;
    const closing = !!view.open && 'open' in change && !change.open && !('complaint' in change);
    view = { ...view, ...change };
    onMove({ open: view.open, complaint: view.complaint });
    render();
    side.focus({ preventScroll: true }); // the button that was pressed is gone
    (small.matches ? document.documentElement : body).scrollTop = closing ? listTop : 0;
  };
  const render = () => {
    const { open, complaint, suspects } = view, part = partOf(view);
    heading.textContent = complaint ? 'Not sure which one.' : 'Your log';
    const [n, unit] = complaint ? [suspects.length, suspects.length === 1 ? 'possible cause' : 'possible causes']
      : [log.steps.length, log.steps.length === 1 ? 'step' : 'steps'];
    status.replaceChildren(el('b', {}, String(n)), ` ${unit}`);
    map.update(part.steps, { looks: new Map(log.steps.map(({ step }) => [step, look(view, step)])), open: open ?? complaint, focus: open, pick: true });
    const panel = (open ? oneStep : complaint ? causes : allSteps)(view, go);
    if (part.of) { // above a list that may be long, below a card
      const { of, missing, steps } = part, name = stepName(of);
      panel.body.splice(open ? panel.body.length : 1, 0, el('p', { class: 'hint next' }, steps.length === 1 ? `The map shows only ${name}, because it builds on nothing.`
        : `The map shows only ${name} and ` + (missing ? `the nearest steps it builds on. ${count(missing, 'more step')} ${missing === 1 ? 'is' : 'are'} left out.` : 'what it builds on.')));
    }
    body.replaceChildren(...panel.body);
    actions.replaceChildren(...panel.actions ?? []);
  };

  render();
  return el('section', { class: 'company own-log' },
    el('div', { class: 'bar wrap' }, heading, status, button('Load another', another, 'quiet')),
    el('div', { class: 'stage' }, map.element, side),
    honest);
}

/** Choose a file, look at it. Nothing is sent anywhere. The browser keeps the file until another one is loaded. */
export const ownLogScreen: Screen = async (root, leaving) => {
  const honest = el('p', { class: 'honest wrap' }, PRIVATE), fail = () => { honest.textContent = UNSAVED; };
  const kept = keep('log', fail), place = keep('log-place', fail);
  let latest = 0;

  const load = async (read: () => Promise<string>, before?: Place) => {
    const mine = ++latest;
    const current = () => mine === latest && !leaving.aborted;
    try {
      const text = await read(), log = await readLog(text);
      if (!current()) return;
      if (!before) {
        const written = kept.save(text);
        place.clear();
        // Shown once it is saved, so that a reload right after that finds it. A slow store does not hold it up for long.
        await Promise.race([written, new Promise(done => setTimeout(done, SOON))]);
        if (!current()) return;
      }
      const screen = drawLog(log, before ?? {}, now => void place.save(JSON.stringify(now)), honest, () => {
        kept.clear();
        place.clear();
        choose();
        root.querySelector('h1')!.focus();
      }, leaving);
      root.replaceChildren(screen);
      scrollTo(0, 0);
      screen.querySelector('h1')!.focus({ preventScroll: true });
    } catch (error) {
      if (!current()) return;
      const said = error instanceof LogError ? error.message : 'This file could not be read.', open = root.querySelector('.own-log .side .body');
      if (open) { // a file dropped on an open log
        open.querySelector('.error')?.remove();
        const note = el('p', { class: 'error', role: 'alert' }, `${said} This log stays open.`);
        open.prepend(note);
        note.scrollIntoView({ block: 'center' }); // the panel scrolls, on a phone the page
        return;
      }
      choose(said);
    }
  };
  const loadFile = (file: File) => load(() => {
    if (file.size > LIMIT.bytes) throw new LogError(`This file is too large. Postflight reads up to ${LIMIT.bytes / 1e6} MB.`);
    return file.text();
  });
  const loadExample = () => load(async () => {
    const answer = await fetch(exampleUrl, { signal: leaving });
    if (!answer.ok) throw new LogError('The example could not be loaded. Try again.');
    return answer.text();
  });

  const choose = (error = '') => {
    const input = el('input', { type: 'file', accept: '.jsonl,.ndjson,.json,.txt,.log', hidden: true, 'aria-label': 'Log file' });
    input.addEventListener('change', () => { if (input.files?.[0]) void loadFile(input.files[0]); });
    const pick = button('Choose a file', () => input.click());
    root.replaceChildren(el('section', { class: 'load wrap' },
      el('div', {},
        el('h1', { tabindex: '-1' }, 'Load your', el('br'), 'own log.'),
        el('p', { class: 'lead' }, 'See what every result builds on, and check the log for changes.')),
      el('div', { class: 'drop' },
        ...(error ? [el('p', { class: 'problem', role: 'alert' }, error)] : []),
        el('h2', {}, 'Your log file'),
        el('p', {}, 'Drop it here or choose it. One JSON entry per line, like in ',
          el('a', { href: exampleUrl, download: 'example-log.jsonl' }, 'the example'), '.'),
        el('div', { class: 'ways' }, pick, button('Open the example', () => void loadExample(), 'quiet')),
        el('p', { class: 'honest' }, honest.textContent), input)));
    if (error) pick.focus();
  };

  // A file dropped beside the field would make the browser leave the page.
  const hover = (on: boolean) => root.querySelector('.drop')?.classList.toggle('over', on);
  addEventListener('dragover', event => { event.preventDefault(); hover(true); }, { signal: leaving });
  addEventListener('dragleave', event => { if (!event.relatedTarget) hover(false); }, { signal: leaving });
  addEventListener('drop', event => {
    event.preventDefault();
    hover(false);
    const file = event.dataTransfer?.files[0];
    if (file) void loadFile(file);
  }, { signal: leaving });
  const [last, where] = await Promise.all([kept.load(), place.load()]);
  if (leaving.aborted) return;
  if (!last) choose();
  else await load(async () => last.text, placeIn(where?.text));
};
