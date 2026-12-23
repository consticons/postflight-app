import type { Break, LogEntry } from '../../core/index.ts';
import { el } from '../dom.ts';
import type { Story } from '../story.ts';
import { count, listed, resultText, stepName } from '../text.ts';
import { button, type DrawPanel, fields } from './panel.ts';

/** `main` is the first run. Every rewind starts another branch: `fix-1`, `fix-2`. */
const branchName = (branch: string): string => (branch === 'main' ? 'First run' : `After rewind ${branch.replace(/^\D+/, '')}`);

const row = (title: string, state: string, ...content: Node[]) =>
  el('div', { class: 'row' }, el('b', {}, title), el('span', { class: 'state' }, state), ...content);
const hash = (title: string, value: string) => row(title, '', el('code', {}, value));

/** One entry: a line to read, and everything that is recorded behind it. */
function entryRow({ flight }: Story, entry: LogEntry, i: number): HTMLElement {
  const result = (out: string) => flight!.blobs.get(out);
  const line = (name: string, side: string, text: string) => el('summary', {},
    el('span', { class: 'nr' }, String(i + 1)), el('b', {}, name), el('span', { class: 'agent' }, side), el('span', { class: 'result' }, text));
  const more = entry.type === 'rewind' ? [row('Undone', '', el('p', {}, listed(entry.affected.map(stepName))))] : [
    ...entry.reads.map(read => row(`Read the ${read.step}`, `entry ${read.seq + 1}`, fields(result(read.out)))),
    row(entry.reads.length ? `Wrote the ${entry.step}` : 'What it says', entry.type === 'stop' ? 'stopped in time' : entry.external ? 'left the company' : '',
      fields(result(entry.out))),
    ...(entry.type === 'step' && entry.note ? [row('Why it ran', '', el('p', {}, stepName(entry.note)))] : []),
    ...(entry.type === 'stop' && entry.why ? [row('Why it was stopped', '', el('p', {}, entry.why))] : []),
  ];
  return el('li', {}, el('details', { class: entry.type },
    entry.type === 'rewind' ? line(`Rewind to the ${entry.step}`, '', `${count(entry.affected.length, 'step')} undone. Nothing was deleted from the log.`)
      : line(entry.type === 'stop' ? `${stepName(entry.step)}, stopped` : stepName(entry.step), entry.agent, resultText(result(entry.out))),
    el('div', { class: 'card' }, ...more, hash('Hash of the entry before', entry.prev), hash('Hash of this entry', entry.hash))));
}

/** Every entry in the order it was written, and the check that nobody changed one. */
export const logPanel: DrawPanel = story => {
  const { log } = story.flight!, rows = log.map((entry, i) => entryRow(story, entry, i));
  const title = el('h2', {}, 'Every step is recorded.');
  const text = el('p', {}, 'Every entry carries the hash of the one before it. A later change breaks the chain.');
  const proof = el('div', { class: 'proof' }, el('div', { role: 'status' }, title, text));

  const show = (broken: Break | undefined) => {
    proof.className = `proof ${broken ? 'wrong' : 'right'}`;
    title.textContent = broken ? 'Something was changed.' : 'Nothing was changed.';
    text.textContent = broken ? `Entry ${broken.line}: ${broken.why}`
      : `All ${count(log.length, 'entry', 'entries')} fit together. A missing end would not show.`;
    check.textContent = 'Check again';
    const row = broken && rows[broken.line - 1];
    row?.classList.add('wrong');
    row?.querySelector('details')?.toggleAttribute('open', true);
    proof.querySelector('.goto')?.remove();
    if (!row) return;
    const go = button(`Show entry ${broken.line}`, () => {
      row.scrollIntoView({ block: 'center' });
      row.querySelector('summary')?.focus({ preventScroll: true });
    });
    go.classList.add('goto');
    check.before(go);
  };
  const check = button('Check that nothing was changed', async () => show(await story.inspect()));
  proof.append(check);

  const groups: HTMLElement[] = [];
  log.forEach((entry, i) => {
    if (entry.branch !== log[i - 1]?.branch) {
      groups.push(el('h2', { class: 'branch' }, branchName(entry.branch)), el('ol', { class: 'entries', start: i + 1, 'aria-label': branchName(entry.branch) }));
    }
    groups.at(-1)!.append(rows[i]!);
  });
  return { body: [proof, ...groups], actions: [button('Back', () => story.read(false), 'quiet')] };
};
