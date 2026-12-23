import { account } from '../../account/index.ts';
import type { Choice } from '../../companies/index.ts';
import { realReady } from '../agents.ts';
import { el } from '../dom.ts';
import { wayBack } from '../netlayout.ts';
import { netMap, small } from '../netmap.ts';
import { keep } from '../keep.ts';
import { againPanel } from '../panels/again.ts';
import { chooser } from '../panels/choose.ts';
import { logPanel } from '../panels/log.ts';
import type { DrawPanel } from '../panels/panel.ts';
import { fixPanel, previewPanel } from '../panels/rewind.ts';
import { runTitle, savedRuns, saveRun, whySaveFailed } from '../panels/saved.ts';
import { foundPanel, searchPanel } from '../panels/search.ts';
import { stepPanel } from '../panels/step.ts';
import { stepsPanel } from '../panels/steps.ts';
import type { Screen } from '../router.ts';
import { type Phase, Story } from '../story.ts';
import { count, HONEST } from '../text.ts';

const PANELS: Record<Phase, DrawPanel> = {
  ready: stepsPanel, running: stepsPanel, ran: stepsPanel, searching: searchPanel, found: foundPanel,
  preview: previewPanel, fix: fixPanel, rerunning: againPanel, done: againPanel,
};

const title = (story: Story): string => {
  if (story.reading) return 'The log.';
  switch (story.phase) {
    case 'searching': return 'So it walks back.';
    case 'found': return story.cause ? 'The first wrong step.' : story.company.rules && story.found!.unsure.length ? 'Not everything is checked.' : 'Nothing wrong here.';
    case 'preview': return 'This would go back.';
    case 'fix': return 'Fix it once.';
    case 'rerunning': return 'Only this runs again.';
    case 'done': return story.halt ? 'One step did not work.' : story.allRight ? 'Everything is right again.' : story.again.held.length
      ? `${count(story.again.held.length, 'step')} wait${story.again.held.length === 1 ? 's' : ''} for you.` : story.onlyUnsure ? 'Not everything is checked yet.' : 'Not everything is right yet.';
    case 'ran': if (story.own) return story.mistake ? 'Something is wrong now.' : 'Break any step.';
    // falls through
    default: return 'Your company';
  }
};

/**
 * A new panel puts its buttons where the last ones were. For this long they do not react, so that a double click
 * cannot confirm something nobody has read.
 */
const SETTLE = 600;

/** The step a panel is about. Nothing if it is about the whole company. */
const near = (story: Story): string | undefined => {
  if (story.open) return story.open;
  // A model takes its time. The strip follows its work, so that the words about it stay in sight.
  if (story.busy && story.company.rules && ['rerunning', 'done'].includes(story.phase)) return story.again.ran.at(-1) ?? story.cause?.step;
  if (story.phase === 'running' && story.company.rules) return story.entries.at(-1)?.step ?? busiest(story.company.steps);
  switch (story.phase) {
    case 'ready': return busiest(story.company.steps);
    case 'ran': return story.own ? story.noticed : story.company.complaint.step; // the card says that somebody complained, or that nobody did
    case 'found': case 'preview': case 'fix': return story.cause?.step ?? story.complaint; // no cause if nothing is wrong
    // The first one that waits for a yes. A model may also leave one behind that is wrong or that nobody could check.
    case 'done': return story.halt?.step ?? story.drafts.keys().next().value ?? (story.company.rules && story.openEnd);
    default: return undefined;
  }
};

/** The step most others read. Around it there is the most to see. */
const busiest = (steps: readonly { id: string; reads: readonly string[] }[]): string | undefined => {
  const readers = (id: string) => steps.filter(({ reads }) => reads.includes(id)).length;
  return steps.reduce((most, one) => (readers(one.id) > readers(most.id) ? one : most), steps[0]!)?.id;
};

/** The number beside the title. It always comes from the core. */
const figure = (story: Story): [number, string] => {
  const { ran, reused } = story.again, all = story.company.steps.length;
  if (story.reading) return [story.flight!.log.length, 'entries'];
  switch (story.phase) {
    case 'searching': return [story.possible, story.possible === 1 ? 'possible cause' : 'possible causes'];
    case 'found': { const n = story.found!.first.length; return [n, n === 1 ? 'cause' : 'causes']; }
    case 'preview': return [story.proposal!.affected.length, `of ${all} steps`];
    case 'fix': { const n = story.plan!.affected.length; return [n, n === 1 ? 'step went back' : 'steps went back']; }
    case 'rerunning': case 'done': return [ran.length + reused.length, `of ${count(story.plan!.affected.length, 'step')} done`];
    default: return [story.shown, `of ${all} steps`];
  }
};

/**
 * Run the company, find the first wrong step, rewind, fix, run again. The net stays, the panel beside it changes.
 * With `own` the visitor breaks a step first, without it the company brings its own mistake.
 */
export const companyScreen = (own: boolean, choice: Choice): Screen => async (root, leaving) => {
  const heading = el('h1'), status = el('p', { class: 'count', role: 'status' });
  const start = el('button', { class: 'btn', type: 'button' });
  const log = el('button', { class: 'btn quiet log', type: 'button' }, 'Log'), save = el('button', { class: 'btn quiet log', type: 'button' }, 'Save');
  const about = choice.honest ?? HONEST, honest = el('p', { class: 'honest wrap' }, about);
  const body = el('div', { class: 'body' }), actions = el('div', { class: 'actions' });
  const side = el('section', { class: 'side', 'aria-label': 'Details', tabindex: '-1' }, body, actions);
  let story: Story, visit: AbortController, shown = '', settled = 0, ready = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const place = `${own ? 'break' : 'run'}${choice.path}`;
  /** The visit that was saved last, and what to say about the last try. It is said until the visit goes on. */
  let kept = '', tried = '', note: Node[] = [];
  /** A page that is left stops its calls to a model. That is no failure of the agent, so it is not saved as one. */
  let left = false;
  /** Was a step still at work then? Its failure may only come from leaving, so it is not saved until something new begins. */
  let cutOff: 'no' | 'working' | 'ended' = 'no';
  const leave = () => {
    left = true;
    if (story?.busy) cutOff = 'working';
  };
  const stay = () => {
    if (!left || leaving.aborted) return;
    left = false;
    cutOff = 'no';
    const text = story?.save();
    if (text) void saved.save(text);
  };
  addEventListener('pagehide', leave, { signal: leaving });
  addEventListener('pageshow', stay, { signal: leaving });
  // The calls stop before `pagehide`, long before it if the server is slow. Only somebody who goes on here did not leave.
  if (choice.make({ mistake: !own }).rules) {
    addEventListener('beforeunload', leave, { signal: leaving });
    for (const sign of ['pointerdown', 'keydown']) addEventListener(sign, () => { if (cutOff === 'no') stay(); }, { signal: leaving, capture: true });
  }
  const saved = keep(place, () => { honest.textContent = `${about} This browser cannot save, so a reload starts from the beginning.`; });

  const company = choice.make({ mistake: !own }), map = netMap({
    departments: company.departments, empty: '', crowded: 'This company is too large for the map. All steps are in the list.',
    signal: leaving,
    onPick: step => {
      if (!story.drafts.has(step) || story.output(step) !== undefined) story.show(step);
      else if (story.canOpen) {
        const card = side.querySelector(`[data-asks="${CSS.escape(step)}"]`);
        card?.scrollIntoView({ block: 'nearest' });
        card?.animate({ outline: ['4px solid #a9bfff', '4px solid #a9bfff', '4px solid transparent'], outlineOffset: '2px' }, 1200);
      }
    },
  });

  const planned = company.steps.map(({ id, agent, reads }) => ({ step: id, agent, reads: reads.map(step => ({ step })) }));

  const settle = () => {
    const left = settled - performance.now();
    clearTimeout(timer);
    side.querySelectorAll('[data-settling]').forEach(button => {
      button.removeAttribute('data-settling');
      button.removeAttribute('aria-disabled');
    });
    if (left <= 0) return;
    side.querySelectorAll('.btn:not([aria-disabled])').forEach(button => {
      button.setAttribute('data-settling', '');
      button.setAttribute('aria-disabled', 'true');
    });
    timer = setTimeout(settle, left);
  };
  const wait = () => { settled = performance.now() + SETTLE; settle(); };
  side.addEventListener('click', event => {
    if (!(event.target as Element).closest('[data-settling]')) return;
    event.stopPropagation();
    wait(); // still clicking
  }, true);

  const render = () => {
    if (cutOff === 'working' && !story.busy) cutOff = 'ended';
    else if (cutOff === 'ended' && story.busy) stay();
    const [number, unit] = figure(story), page = `${story.phase} ${story.open ?? ''} ${story.reading}`;
    heading.textContent = title(story);
    heading.classList.toggle('right', story.allRight && !story.reading);
    status.replaceChildren(el('b', { class: story.phase === 'found' && story.cause && !story.reading ? 'wrong' : '' }, String(number)), ` ${unit}`);

    const running = story.phase === 'running' && !company.rules; // it is over in a moment. A model may hang, so there is a way out.
    start.className = story.phase === 'ready' || running ? 'btn' : 'btn quiet';
    start.textContent = story.phase === 'ready' ? 'Run the company' : running ? 'Running' : 'Start over';
    start.toggleAttribute('aria-disabled', running);
    log.hidden = story.phase === 'ready' || story.phase === 'running';
    log.toggleAttribute('aria-disabled', !story.canRead);
    log.setAttribute('aria-pressed', String(story.reading));
    screen.classList.toggle('reading', story.reading);
    const text = story.save();
    if (text !== tried) note = [];
    save.hidden = log.hidden;
    save.textContent = text && text === kept ? 'Saved' : 'Save';
    save.toggleAttribute('aria-disabled', !text || text === kept);

    // Before the run the map shows who works here. The lines come with the steps. A model takes its time, so its map fills up too.
    map.update(story.entries.length && !company.rules ? story.entries : planned, {
      looks: story.looks(), shown: story.shown, open: story.open, focus: near(story), pick: story.canOpen,
      way: story.phase === 'found' && story.cause ? wayBack(story.entries, story.complaint!, story.cause.step) : [],
    });

    const panel = (story.reading ? logPanel : story.open ? stepPanel : PANELS[story.phase])(story), focused = side.contains(document.activeElement);
    const top = body.scrollTop;
    body.replaceChildren(...[story.altered ? `Somebody changed the saved log. ${story.reading ? 'Check' : 'Open the log and check'} it to see where.` : '', story.error]
      .filter(Boolean).map(text => el('p', { class: 'error', role: 'alert' }, text)), ...note,
      ...(story.phase === 'ready' ? chooser(choice, own, ready) : []), ...panel.body, ...(story.phase === 'ready' ? [others.element] : []));
    actions.replaceChildren(...panel.actions ?? []);
    const growing = story.phase === 'running' || story.phase === 'rerunning';
    body.scrollTop = growing ? body.scrollHeight : page === shown ? top : 0;
    // The button that was pressed is gone, so the keyboard goes on from the new panel.
    if (focused && document.activeElement === document.body) side.focus({ preventScroll: true });
    if (page !== shown && shown && small.matches) scrollTo(0, 0);
    if (page !== shown) wait();
    else settle();
    shown = page;
    if (text && !left) void saved.save(text);
  };

  const fresh = () => {
    visit?.abort();
    visit = new AbortController();
    story = new Story(company, render, AbortSignal.any([leaving, visit.signal]), undefined, own);
  };
  const begin = () => {
    fresh();
    render();
    others.refresh();
  };

  save.addEventListener('click', async () => {
    const text = story.save();
    if (!text || save.hasAttribute('aria-disabled')) return;
    save.setAttribute('aria-disabled', 'true');
    save.textContent = 'Saving';
    let said: Node;
    try {
      await saveRun(place, runTitle(company.rules ? `${choice.name} with AI` : choice.name, story), text);
      kept = text;
      said = el('p', { class: 'note', role: 'status' }, ...account?.user ? ['Saved in your account.'] : account
        ? ['Saved in this browser. ', el('a', { href: '#/sign-in' }, 'Sign in'), ' to have it everywhere.'] : ['Saved in this browser.']);
    } catch (error) {
      console.warn(error);
      said = el('p', { class: 'error', role: 'alert' }, whySaveFailed(error));
    }
    if (leaving.aborted || story.save() !== text) return story.busy ? undefined : render();
    tried = text;
    note = [said];
    render();
    side.querySelector('.body')!.scrollTop = 0;
  });
  start.addEventListener('click', () => {
    if (story.phase === 'ready') void story.run();
    else if (!start.hasAttribute('aria-disabled')) {
      saved.clear();
      begin();
    }
  });
  log.addEventListener('click', () => story.read(!story.reading));
  const screen = el('section', { class: 'company' },
    el('div', { class: 'bar wrap' }, heading, status, log, save, start),
    el('div', { class: 'stage' }, map.element, side),
    honest);
  void realReady().then(yes => {
    ready = yes;
    if (yes && story?.phase === 'ready' && !leaving.aborted) render();
  });

  const load = async () => {
    const last = await saved.load();
    if (leaving.aborted) return;
    root.append(screen);
    if (!last) return begin();
    try {
      fresh();
      await story!.restore(last.text, last.sealed);
      if (leaving.aborted) return;
      if (story!.altered) logPanel(story!); // if the change makes the log unreadable, better now than on a click
      render();
    } catch {
      if (leaving.aborted) return;
      saved.clear();
      begin();
      story!.error = 'The last run could not be opened again, so this is a new one.';
      render();
    }
  };
  const others = savedRuns(place, () => void load(), leaving);
  await load();
};
