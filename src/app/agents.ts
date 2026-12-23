import { type Ask, agentsReady, askFunction, departure, playback, type Recording } from '../ai/call.ts';
import { withModel } from '../ai/company.ts';
import { recordings } from '../ai/recordings.ts';
import { type Choice, companies } from '../companies/index.ts';

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key } = (import.meta.env ?? {}) as Record<string, string | undefined>;
const place = url && key ? { url, key } : undefined;

/** After a minute without a new page nobody is leaving any more. */
const { leave, back, stillHere } = departure(60_000);
for (const sign of ['beforeunload', 'pagehide']) globalThis.addEventListener?.(sign, leave);
globalThis.addEventListener?.('pageshow', event => { if (event.persisted) back(); });

const REAL = '/ai', RECORDED = '/recorded';
const variant = (choice: Choice, path: string, honest: string, ask: Ask): Choice =>
  ({ ...choice, path: choice.path + path, honest, make: options => withModel(choice, options, ask) });

/** The companies with real AI agents. Empty as long as Supabase is not connected. */
export const real: readonly Choice[] = place
  ? companies.map(choice => variant(choice, REAL, 'The agents in this run are a real AI model. Recording, search and replay are real.', askFunction(place, stillHere))) : [];

/** Runs of real AI agents from an earlier day. They can be watched and repaired, but not broken: no answer was recorded for that. */
export const recordedChoices = (from: Readonly<Record<string, Recording>>): Choice[] => companies.filter(({ name }) => from[name]).map(choice =>
  variant(choice, RECORDED, 'Recorded run. The answers come from an earlier run of a real AI model.', playback(from[choice.name]!)));
export const recorded: readonly Choice[] = recordedChoices(recordings);

let known: Promise<boolean> | undefined;
/** Asks once per visit whether there is a key. Without Supabase nobody is asked. */
export const realReady = (): Promise<boolean> => known ??= place ? agentsReady(place) : Promise.resolve(false);

/** One company, with every kind of agents it can run on right now. */
export function kinds(chosen: Choice, own: boolean, ready: boolean): { name: string; choice: Choice }[] {
  const same = ({ name }: Choice) => name === chosen.name;
  const found = [
    { name: 'Fixed rules', choice: companies.find(same) },
    { name: 'Real AI agents', choice: ready || real.includes(chosen) ? real.find(same) : undefined },
    { name: 'Recorded run', choice: own ? undefined : recorded.find(same) },
  ];
  return found.filter((one): one is { name: string; choice: Choice } => !!one.choice);
}
