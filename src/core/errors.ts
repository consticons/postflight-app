/** A step has no result. `cause` says why, or `stopped` that its built-in check stopped it twice. */
export class StepError extends Error {
  readonly step: string;
  readonly stopped: boolean;
  constructor(step: string, cause?: unknown) {
    const why = cause instanceof Error ? cause.message : String(cause);
    super(cause === undefined ? `the check stopped ${step} twice` : `${step} failed: ${why}`, cause === undefined ? {} : { cause });
    this.step = step;
    this.stopped = cause === undefined;
  }
}
