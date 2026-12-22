import { Postflight, type StepDef, type StepEntry } from '../core/index.ts';

/** Runs a company from an empty log. `onStep` hears about every entry as soon as it is in the log. */
export async function runCompany(
  steps: readonly StepDef[], onStep: (entry: StepEntry, flight: Postflight) => void | Promise<void> = () => {},
): Promise<Postflight> {
  const flight = new Postflight();
  for (const step of steps) await onStep(await flight.step(step), flight);
  return flight;
}

/** The steps in the log, in the order they ran. */
export const stepEntries = (flight: Postflight): StepEntry[] => flight.log.filter(entry => entry.type === 'step');
