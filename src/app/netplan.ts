import { type NetPlan, planMap, type Wish } from './netsize.ts';

/** Maps that were asked for before, so that starting over is instant. */
const known = new Map<string, Promise<NetPlan>>(), KEEP = 20;
/** The map the worker is busy with. There is one at a time: whoever asks for the next one no longer needs it. */
let busy: { wish: Wish; done(plan: NetPlan | Promise<NetPlan>): void } | undefined;
let worker: Worker | undefined, broken = false;

/** Without a worker the page finds the places itself. Slower to react, but the map is there. */
function alone(): void {
  broken = true;
  worker = undefined;
  const open = busy;
  busy = undefined;
  open?.done(new Promise(made => made(planMap(open.wish))));
}

function start(): Worker | undefined {
  try {
    const made = new Worker(new URL('./networker.ts', import.meta.url), { type: 'module' });
    made.addEventListener('message', ({ data }: MessageEvent<NetPlan>) => {
      if (made !== worker) return;
      busy?.done(data);
      busy = undefined;
    });
    made.addEventListener('error', () => { if (made === worker) alone(); });
    return made;
  } catch {
    broken = true; // some browsers and settings do not allow it
    return undefined;
  }
}

async function ask(wish: Wish): Promise<NetPlan> {
  if (busy) { // stopped in the middle, or a quick visitor would wait for every map on the way
    known.delete(JSON.stringify(busy.wish));
    busy = undefined;
    worker?.terminate();
    worker = undefined;
  }
  if (!broken) worker ??= start();
  if (!worker) return planMap(wish);
  const to = worker;
  return new Promise(done => {
    busy = { wish, done };
    to.postMessage(wish);
  });
}

/** Finds the places for a map in the background. If another map is asked for before this one is done, it never comes. */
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
