import { type NetPlan, planMap, type Wish } from './netsize.ts';

/** Maps that were asked for before, so that starting over is instant. */
const known = new Map<string, Promise<NetPlan>>(), KEEP = 20;
const waiting = new Map<number, { wish: Wish; done(plan: NetPlan): void }>();
let worker: Worker | undefined, broken = false, next = 0;

/** Without a worker the page finds the places itself. Slower to react, but the map is there. */
function alone(): void {
  broken = true;
  worker = undefined;
  waiting.forEach(({ wish, done }) => done(planMap(wish)));
  waiting.clear();
}

function ask(wish: Wish): Promise<NetPlan> {
  if (broken) return Promise.resolve(planMap(wish));
  if (!worker) {
    worker = new Worker(new URL('./networker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data: { id, plan } }: MessageEvent<{ id: number; plan: NetPlan }>) => {
      waiting.get(id)?.done(plan);
      waiting.delete(id);
    });
    worker.addEventListener('error', alone);
  }
  return new Promise(done => {
    waiting.set(++next, { wish, done });
    worker!.postMessage({ id: next, wish });
  });
}

/** Finds the places for a map in the background. */
export function planNet({ items, ...rest }: Wish): Promise<NetPlan> {
  // Only what the map needs, so that a plan made before the run fits the entries of the log.
  const wish = { ...rest, items: items.map(({ step, agent, reads }) => ({ step, agent, reads: reads.map(read => ({ step: read.step })) })) };
  const key = JSON.stringify(wish);
  let plan = known.get(key);
  if (!plan) {
    if (known.size >= KEEP) known.delete(known.keys().next().value!);
    known.set(key, plan = ask(wish));
  }
  return plan;
}
