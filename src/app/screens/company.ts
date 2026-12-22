import { orderCompany } from '../../companies/order.ts';
import { el } from '../dom.ts';
import { drawNet, type Net } from '../net.ts';
import { againPanel } from '../panels/again.ts';
import type { DrawPanel } from '../panels/panel.ts';
import { fixPanel, previewPanel } from '../panels/rewind.ts';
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
  switch (story.phase) {
    case 'searching': return 'So it walks back.';
    case 'found': return story.cause ? 'The first wrong step.' : 'Nothing wrong here.';
    case 'preview': return 'This would go back.';
    case 'fix': return 'Fix it once.';
    case 'rerunning': return 'Only this runs again.';
    case 'done': return story.allRight ? 'Everything is right again.' : story.again.held.length
      ? `${count(story.again.held.length, 'step')} wait${story.again.held.length === 1 ? 's' : ''} for you.` : 'Not everything is right yet.';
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

/** The number beside the title. It always comes from the core. */
const figure = (story: Story): [number, string] => {
  const { ran, reused } = story.again, all = story.company.steps.length;
  switch (story.phase) {
    case 'searching': return [story.possible, story.possible === 1 ? 'possible cause' : 'possible causes'];
    case 'found': { const n = story.found!.first.length; return [n, n === 1 ? 'cause' : 'causes']; }
    case 'preview': return [story.proposal!.affected.length, `of ${all} steps`];
    case 'fix': { const n = story.plan!.affected.length; return [n, n === 1 ? 'step to run again' : 'steps to run again']; }
    case 'rerunning': case 'done': return [ran.length + reused.length, `of ${count(story.plan!.affected.length, 'step')} done`];
    default: return [story.shown, `of ${all} steps`];
  }
};

/**
 * Run the company, find the first wrong step, rewind, fix, run again. The net stays, the panel beside it changes.
 * With `own` the visitor breaks a step first, without it the company brings its own mistake.
 */
export const companyScreen = (own: boolean): Screen => (root, leaving) => {
  const heading = el('h1'), status = el('p', { class: 'count', role: 'status' });
  const start = el('button', { class: 'btn', type: 'button' });
  const map = el('div', { class: 'map' }), body = el('div', { class: 'body' }), actions = el('div', { class: 'actions' });
  const side = el('section', { class: 'side', 'aria-label': 'Details', tabindex: '-1' }, body, actions);
  let story: Story, net: Net | undefined, visit: AbortController, shown = '', settled = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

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
    const [number, unit] = figure(story), page = `${story.phase} ${story.open ?? ''}`;
    heading.textContent = title(story);
    heading.classList.toggle('right', story.allRight);
    status.replaceChildren(el('b', { class: story.phase === 'found' && story.cause ? 'wrong' : '' }, String(number)), ` ${unit}`);

    start.className = story.phase === 'ready' || story.phase === 'running' ? 'btn' : 'btn quiet';
    start.textContent = story.phase === 'ready' ? 'Run the company' : story.phase === 'running' ? 'Running' : 'Start over';
    start.toggleAttribute('aria-disabled', story.phase === 'running');

    if (!story.entries.length) map.replaceChildren(el('p', { class: 'empty' }, 'Nothing has run yet.'));
    else {
      if (!net) map.replaceChildren((net = drawNet(story.entries, step => story.show(step))).element);
      map.classList.toggle('pick', story.canOpen);
      net.show(story.shown);
      net.paint(story.looks(), story.open);
    }

    const panel = (story.open ? stepPanel : PANELS[story.phase])(story), focused = side.contains(document.activeElement);
    const top = body.scrollTop;
    body.replaceChildren(...(story.error ? [el('p', { class: 'error', role: 'alert' }, story.error)] : []), ...panel.body);
    actions.replaceChildren(...panel.actions ?? []);
    const growing = story.phase === 'running' || story.phase === 'rerunning';
    body.scrollTop = growing ? body.scrollHeight : page === shown ? top : 0;
    // The button that was pressed is gone, so the keyboard goes on from the new panel.
    if (focused && document.activeElement === document.body) side.focus({ preventScroll: true });
    if (page !== shown && shown && getComputedStyle(map).display === 'none') scrollTo(0, 0);
    if (page !== shown) wait();
    else settle();
    shown = page;
  };

  const begin = () => {
    visit?.abort();
    visit = new AbortController();
    net = undefined;
    story = new Story(orderCompany({ mistake: !own }), render, AbortSignal.any([leaving, visit.signal]), undefined, own);
    render();
  };

  start.addEventListener('click', () => {
    if (story.phase === 'ready') void story.run();
    else if (story.phase !== 'running') begin();
  });
  root.append(el('section', { class: 'company' },
    el('div', { class: 'bar wrap' }, heading, status, start),
    el('div', { class: 'stage' }, map, side),
    el('p', { class: 'honest wrap' }, HONEST)));
  begin();
};
