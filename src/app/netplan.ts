import { type NetPlan, planMap, type Wish } from './netsize.ts';

/** Maps that were asked for before, so that starting over is instant. */
const known = new Map<string, Promise<NetPlan>>(), KEEP = 20;
interface Job { key: string; wish: Wish; wanted: (() => boolean)[]; done(plan: NetPlan | Promise<NetPlan>): void }
/** Maps to find, one after the other. The worker is busy with the first one. */
let jobs: Job[] = [];
let worker: Worker | undefined, broken = false;
const isWanted = ({ wanted }: Job) => wanted.some(ask => ask());

/** Without a worker the page finds the places itself. Slower to react, but the map is there. */
function alone(): void {
  broken = true;
  worker = undefined;
  drop();
  const open = jobs;
  jobs = [];
  open.forEach(({ wish, done }) => done(new Promise(made => made(planMap(wish)))));
}

function start(): Worker | undefined {
  try {
    const made = new Worker(new URL('./networker.ts', import.meta.url), { type: 'module' });
    made.addEventListener('message', ({ data }: MessageEvent<NetPlan>) => {
      if (made !== worker) return;
      jobs.shift()?.done(data);
      go();
    });
    made.addEventListener('error', () => { if (made === worker) alone(); });
    return made;
  } catch {
    broken = true; // some browsers and settings do not allow it
    return undefined;
  }
}

/** Forgets the maps nobody waits for any more. */
function drop(): void {
  const left = jobs.filter(isWanted);
  jobs.forEach(job => { if (!left.includes(job)) known.delete(job.key); });
  jobs = left;
}

/** Gives the first map to the worker. */
function go(): void {
  drop();
  const [job] = jobs;
  if (!job) return;
  if (!broken) worker ??= start();
  if (worker) worker.postMessage(job.wish);
  else alone();
}

/** Stops a map nobody waits for any more, also in the middle, or a quick visitor would wait for every map on the way. */
function tidy(): void {
  const [first] = jobs;
  drop();
  if (!first || jobs[0] === first) return;
  worker?.terminate();
  worker = undefined;
  go();
}

/** Finds the places for a map in the background. If it is no longer `wanted` when another one is asked for, it never comes. */
export function planNet({ items, ...rest }: Wish, wanted = () => true): Promise<NetPlan> {
  // Only what the map needs, so that a plan made before the run fits the entries of the log.
  const wish = { ...rest, items: items.map(({ step, agent, reads }) => ({ step, agent, reads: reads.map(read => ({ step: read.step })) })) };
  const key = JSON.stringify(wish);
  jobs.find(job => job.key === key)?.wanted.push(wanted);
  tidy();
  let plan = known.get(key);
  if (!plan) {
    if (known.size >= KEEP) known.delete(known.keys().next().value!);
    plan = new Promise(done => { jobs.push({ key, wish, wanted: [wanted], done }); });
    known.set(key, plan);
    if (jobs.length === 1) go();
  }
  return plan;
}
