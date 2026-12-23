import { account } from '../account/index.ts';
import { localStore } from './local.ts';
import type { Store } from './store.ts';

export { FullError, type Item, type Store } from './store.ts';

/** Where a visit goes on after a reload. Always this browser: it is quick, and it works without a network. */
export const store: Store = localStore();

/** Saved runs have ids that start like this. Everything else in `store` is a visit that is still open. */
export const RUNS = 'runs/';

/** Where saved runs go: the account of whoever is signed in, otherwise this browser. */
export const runs = (): Store => account?.user?.runs ?? store;
