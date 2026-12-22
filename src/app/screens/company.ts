import { orderCompany } from '../../companies/order.ts';
import { el } from '../dom.ts';
import { drawNet, type Net } from '../net.ts';
import { wayBack } from '../netlayout.ts';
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
    default: return 'Your company';
  }
};

/**
 * A new panel puts its buttons where the last ones were. For this long they do not react, so that a double click
 * cannot confirm something nobody has read.
 */
const SETTLE = 600;

/** Here the panel comes below the net. */
const small = matchMedia('(max-width:1100px)');

/** The step a panel is about. On a small screen the net then shrinks to a strip around it, so that the panel fits. */
const near = (story: Story): string | undefined => story.open
  ?? (['found', 'preview', 'fix'].includes(story.phase) ? story.cause?.step : story.phase === 'done' ? story.drafts.keys().next().value : undefined);

/** The number beside the title. It always comes from the core. */
const figure = (story: Story): [number, string] => {
  const { ran, reused } = story.again, all = story.company.steps.length;
  switch (story.phase) {
    case 'searching': return [story.possible, story.possible === 1 ? 'possible cause' : 'possible causes'];
    case 'found': { const n = story.found!.first.length; return [n, n === 1 ? 'cause' : 'causes']; }
    case 'preview': return [story.proposal!.affected.length, `of ${all} steps`];
    case 'fix': return [story.plan!.affected.length, 'steps to run again'];
    case 'rerunning': case 'done': return [ran.length + reused.length, `of ${story.plan!.affected.length} steps done`];
    default: return [story.shown, `of ${all} steps`];
  }
};

/** Run the company, find the first wrong step, rewind, fix, run again. The net stays, the panel beside it changes. */
export const companyScreen: Screen = (root, leaving) => {
  const heading = el('h1'), status = el('p', { class: 'count', role: 'status' });
  const start = el('button', { class: 'btn', type: 'button' });
  const map = el('div', { class: 'map' }), body = el('div', { class: 'body' }), actions = el('div', { class: 'actions' });
  const side = el('section', { class: 'side', 'aria-label': 'Details', tabindex: '-1' }, body, actions);
  let story: Story, net: Net | undefined, visit: AbortController, shown = '', settled = 0;
  let drawn: [number, number] = [0, 0];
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
      if (!net) {
        // The map is always laid out for its full size, not for the strip or the empty state.
        map.classList.remove('near');
        map.replaceChildren();
        drawn = [map.clientWidth, map.clientHeight];
        net = drawNet(story.entries, {
          width: drawn[0], height: drawn[1], departments: story.company.departments, onPick: step => story.show(step),
        });
        map.replaceChildren(net.element);
      }
      const focus = near(story);
      map.classList.toggle('pick', story.canOpen);
      map.classList.toggle('near', !!focus);
      net.show(story.shown);
      net.paint(story.looks(), {
        open: story.open, way: story.phase === 'found' && story.cause ? wayBack(story.entries, story.complaint!, story.cause.step) : [],
      });
      net.look(focus && small.matches ? focus : undefined, map.clientWidth, map.clientHeight);
    }

    const panel = (story.open ? stepPanel : PANELS[story.phase])(story), focused = side.contains(document.activeElement);
    const top = body.scrollTop;
    body.replaceChildren(...(story.error ? [el('p', { class: 'error', role: 'alert' }, story.error)] : []), ...panel.body);
    actions.replaceChildren(...panel.actions ?? []);
    const growing = story.phase === 'running' || story.phase === 'rerunning';
    body.scrollTop = growing ? body.scrollHeight : page === shown ? top : 0;
    // The button that was pressed is gone, so the keyboard goes on from the new panel.
    if (focused && document.activeElement === document.body) side.focus({ preventScroll: true });
    if (page !== shown && shown && small.matches) scrollTo(0, 0);
    if (page !== shown) wait();
    else settle();
    shown = page;
  };

  // Another window size gets its own map. The strip on a small screen is part of the same one.
  const watch = new ResizeObserver(() => {
    if (!net || !map.clientWidth) return;
    const strip = small.matches && map.classList.contains('near');
    if (Math.abs(map.clientWidth - drawn[0]) < 40 && (strip || Math.abs(map.clientHeight - drawn[1]) < 80)) return;
    net = undefined;
    render();
  });
  watch.observe(map);
  leaving.addEventListener('abort', () => watch.disconnect());

  const begin = () => {
    visit?.abort();
    visit = new AbortController();
    net = undefined;
    story = new Story(orderCompany(), render, AbortSignal.any([leaving, visit.signal]));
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
