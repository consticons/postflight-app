import { localStore } from './local.ts';
import type { Store } from './store.ts';

export type { Store } from './store.ts';

/** The one place where the app decides where it saves. Without Supabase that is always this browser. */
export const store: Store = localStore();
