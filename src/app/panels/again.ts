import { canonical, type Json } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { count, fieldName, listed, fieldsOf, plain, stepName } from '../text.ts';
import { shouldBe } from './card.ts';
import { button, type DrawPanel, fields, working } from './panel.ts';

/** Before and after, side by side. Fields that stayed the same are left out. */
function change(story: Story, step: string, after: Json | undefined): HTMLElement {
  const now = new Map(fieldsOf(after)), right = story.checks.get(step)?.result === 'cleared';
  const rows = fieldsOf(story.previous(step)).filter(([key, value]) => plain(now.get(key)) !== plain(value));
  if (!rows.length) return el('p', { class: 'same' }, story.again.reused.includes(step) ? 'Did not have to run again' : 'Same result as before');
  return el('div', { class: 'change' }, ...rows.flatMap(([key, value]) => [
    el('span', { class: 'field' }, fieldName(key)), el('span', { class: 'was' }, plain(value)), el('span', { class: right ? 'now right' : 'now' }, plain(now.get(key)))]));
}

/** What the built-in check stopped, and what the agent wrote on its second try. */
function stopCard(story: Story, step: string, result: Json): HTMLElement {
  const second = story.output(step) ?? story.drafts.get(step), right = new Map(fieldsOf(second));
  const differs = new Set(fieldsOf(result).filter(([key, value]) => right.get(key) !== value).map(([key]) => key));
  return el('article', { class: 'card' },
    el('h2', {}, 'The new check stopped it'),
    el('div', { class: 'row wrong' }, el('b', {}, `The ${story.entry(step).agent} wrote ${canonical(result) === canonical(story.previous(step)) ? 'the same again' : 'this'}`), el('span', { class: 'state' }, 'stopped in time'), fields(result, differs)),
    ...(second === undefined ? [] : [el('div', { class: 'row next' }, el('b', {}, story.spare.includes(step) ? 'The fixed rule wrote' : 'Second try'), fields(second, differs))]));
}

/** A step ended without a result. There is always a way on, and what is done stays done. */
function haltCard(story: Story): HTMLElement {
  const { step, why, final } = story.halt!, { agent } = story.entry(step);
  const tries = why ? [] : story.stops.filter(stop => stop.step === step).slice(-2);
  return el('article', { class: 'card ask' },
    el('h2', {}, why ? `The ${agent} did not finish` : `The check stopped the ${agent} twice`),
    ...tries.map(({ result }, i) => el('div', { class: 'row wrong' }, el('b', {}, i ? 'Second try' : 'First try'), el('span', { class: 'state' }, 'stopped in time'), fields(result))),
    el('div', { class: 'row' }, el('p', {}, `${why ? `${why} ` : ''}Everything before the ${step} is done and stays. The rest waits.`)),
    button('Try again', () => story.goOn()),
    ...(final && story.hasSpare(step) ? [button('Use fixed rules for the rest', () => story.goOn('rules'), 'quiet')] : story.hasSpare(step) ? [button('Use the fixed rule for this step', () => story.goOn('rule'), 'quiet')] : []));
}

/** What would go out, what its check says, and the ways on. */
function draftRows(story: Story, step: string): HTMLElement[] {
  const check = story.draftChecks.get(step), doubt = !!story.company.rules && check !== undefined && check.result !== 'cleared';
  const wrong = check?.result === 'wrong', also = check?.also ?? [];
  return [
    el('div', { class: `row ${wrong ? 'wrong' : 'next'}` }, el('b', {}, 'Would go out now'), ...(doubt ? [el('span', { class: 'state' }, wrong ? 'does not match' : 'not sure')] : []),
      fields(story.drafts.get(step), new Set(wrong && check.field ? [check.field, ...also.map(({ field }) => field)] : []))),
    ...(doubt ? [el('div', { class: 'row' }, el('p', {}, check.why), ...also.map(other => el('p', {}, shouldBe(other)))), button('Write it again', () => story.goOn('again', step))] : []),
    ...(doubt && story.hasSpare(step) ? [button('Use the fixed rule for this step', () => story.goOn('rule', step), 'quiet')] : []),
    button(doubt ? `Approve ${step} anyway` : `Approve ${step}`, () => story.approve(step), doubt ? 'quiet' : 'main'),
  ];
}

/** Results that are wrong or that nobody could check. Only a model leaves some behind. */
function openEnds(story: Story): HTMLElement[] {
  if (!story.company.rules) return [];
  const now = story.entries.map(({ step }) => step).filter(step => story.output(step) !== undefined).map(step => story.checks.get(step));
  const wrong = now.filter(check => check?.result === 'wrong'), unsure = now.filter(check => check?.result === 'unsure');
  const early = story.drafts.size ? ' Look at it before you approve anything.' : ''; // or everything has gone out already
  return [
    ...wrong.slice(0, 1).map(check => el('article', { class: 'card ask' },
      el('h2', {}, `The ${story.entry(check!.step).agent} got it wrong`),
      el('div', { class: 'row' }, el('p', {}, `The ${check!.step} does not follow from what the agent read.${early}`)),
      button(`Open ${stepName(check!.step)}`, () => story.show(check!.step)))),
    ...(unsure.length ? [el('article', { class: 'card ask' },
      el('h2', {}, `Nobody could check ${listed(unsure.map(check => `the ${check!.step}`))}`),
      el('div', { class: 'row' }, el('p', {}, unsure[0]!.why)),
      button('Check again', () => story.recheck()))] : []),
  ];
}

/** Runs again: steps, held steps that wait for a yes, and what came out before and after. */
export const againPanel: DrawPanel = story => {
  const { ran, reused, held } = story.again, done = story.phase === 'done' && !story.busy;
  const halt = done ? story.halt : undefined;
  const waiting = held.filter(step => story.drafts.has(step)), blocked = held.filter(step => !story.drafts.has(step));
  const stops = story.stopped.filter(({ step }) => step !== halt?.step).map(({ step, result }) => stopCard(story, step, result));
  const asks = done && waiting.length > 0;
  // Whatever went out in any run so far and differs from what counts now.
  const sent = [...new Set(story.flight!.log.flatMap(entry => (entry.type === 'step' && entry.external
    && canonical(story.flight!.blobs.get(entry.out)) !== canonical(story.output(entry.step)) ? [entry.step] : [])))];
  const results = story.plan!.affected.filter(step => ran.includes(step) || reused.includes(step));
  return {
    body: [
      ...(story.busy && story.company.rules ? [working()] : []),
      ...(halt ? [haltCard(story)] : done ? openEnds(story) : []),
      ...(asks ? [] : stops),
      ...(asks ? [
        el('p', { class: 'hint' }, 'These would leave the company. In this demo nothing is really sent.'),
        ...waiting.map(step => el('article', { class: 'card ask', 'data-asks': step },
          el('h2', {}, stepName(step)),
          el('div', { class: 'row' }, el('b', {}, 'Sent before'), fields(story.previous(step))),
          ...draftRows(story, step))),
        ...stops, // what waits for a yes comes first
      ] : []),
      ...(blocked.length && done ? [el('p', { class: 'hint' }, `${blocked.map(stepName).join(', ')} will run after that.`)] : []),
      ...(story.spare.length ? [el('p', { class: 'hint' }, `The fixed rule did the work for ${listed(story.spare)}.`)] : []),
      ...(done && !halt ? [el('p', { class: 'hint' }, [`${count(ran.length, 'step')} ran again.`,
        ...(reused.length ? [`${reused.length} did not have to, because nothing ${reused.length === 1 ? 'it' : 'they'} read had changed.`] : []),
        `${story.plan!.untouched.length} stayed as ${story.plan!.untouched.length === 1 ? 'it was' : 'they were'}.`].join(' '))] : []),
      ...(sent.length && story.allRight ? [el('p', { class: 'hint' }, `The wrong ${listed(sent)} had already gone out. Postflight cannot take that back.`)] : []),
      ...(results.length ? [el('div', { class: 'heads', 'aria-hidden': 'true' }, el('span', {}, 'Before'), el('span', {}, 'After'))] : []),
      el('ol', { class: 'changes', 'aria-label': 'Before and after' }, ...results.map(step => {
        const name = el('button', { type: 'button', 'aria-disabled': !done && 'true' }, stepName(step));
        name.addEventListener('click', () => story.show(step));
        return el('li', {}, name, change(story, step, story.output(step)));
      })),
    ],
    // Whoever has seen the example can now try it with a mistake of their own.
    ...(story.allRight && !story.own ? { actions: [el('a', { class: 'btn', href: location.hash.replace('#/run', '#/break') }, 'Now break a step yourself')] } : {}),
  };
};
