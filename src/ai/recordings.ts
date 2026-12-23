import type { Recording } from './call.ts';

/**
 * Runs of real AI agents that can be shown without a key, by the name of the company. Empty, because no real model has
 * run yet. Only real answers belong here, taken with `recorder`. The app labels them "Recorded run".
 */
export const recordings: Readonly<Record<string, Recording>> = {};
