import { steps } from '../../companies/order.ts';
import type { Postflight, StepEntry } from '../../core/index.ts';
import { el } from '../dom.ts';
import { drawNet } from '../net.ts';
import type { Screen } from '../router.ts';
import { runCompany, stepEntries } from '../run.ts';
import { HONEST, resultText, stepName } from '../text.ts';

/** Time between two steps, so that people can follow. The steps themselves take no noticeable time. */
const PAUSE = 160;

/** Run the company: every row and every line comes from an entry in the log. */
export const companyScreen: Screen = (root, signal) => {
  const company = steps();
  const button = el('button', { class: 'btn', type: 'button' }, 'Run the company');
  const count = el('p', { class: 'count', role: 'status' });
  const list = el('ol', { class: 'steps', 'aria-label': 'Steps' });
  const map = el('div', { class: 'map' }, el('p', { class: 'empty' }, 'Nothing has run yet.'));
  const progress = (done: number) => count.replaceChildren(el('b', {}, String(done)), ` of ${company.length} steps`);

  const addRow = (entry: StepEntry, flight: Postflight) => {
    const row = el('li', {},
      el('b', {}, stepName(entry.step)), el('span', { class: 'agent' }, entry.agent),
      el('span', { class: 'result' }, resultText(flight.output(entry.step))));
    list.append(row);
    list.scrollTop = list.scrollHeight;
  };

  const play = async () => {
    list.replaceChildren();
    map.replaceChildren();
    progress(0);
    // The places in the net have to be known before the first step is shown, so the company runs once and is replayed
    // to the eye entry by entry.
    const flight = await runCompany(company), entries = stepEntries(flight), net = drawNet(entries);
    net.show(0);
    map.replaceChildren(net.element);
    for (const [index, entry] of entries.entries()) {
      if (signal.aborted) return;
      addRow(entry, flight);
      net.show(index + 1);
      progress(index + 1);
      await new Promise(done => setTimeout(done, PAUSE));
    }
  };

  // Not `disabled`: that would take the keyboard focus away from the button.
  const run = async () => {
    if (button.hasAttribute('aria-disabled')) return;
    button.setAttribute('aria-disabled', 'true');
    button.textContent = 'Running';
    try {
      await play();
    } catch (error) {
      console.error(error);
      count.textContent = 'The run stopped with an error.';
    } finally {
      button.removeAttribute('aria-disabled');
      button.textContent = 'Run the company';
    }
  };

  button.addEventListener('click', () => void run());
  progress(0);
  root.append(el('section', { class: 'company' },
    el('div', { class: 'bar wrap' }, el('h1', {}, 'Your company'), count, button),
    el('div', { class: 'stage' }, map, list),
    el('p', { class: 'honest wrap' }, HONEST)));
};
