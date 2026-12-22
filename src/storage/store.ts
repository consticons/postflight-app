/**
 * Where the app keeps things. Values are text, so that every store gives back exactly what was put in.
 * A store that cannot be used rejects. The app goes on without saving then.
 */
export interface Store {
  /** Nothing if there is no such thing. */
  get(id: string): Promise<string | undefined>;
  /** Puts it in place of what was there. Calls take effect in the order they were made. */
  put(id: string, text: string): Promise<void>;
  /** Fine too if there is no such thing. */
  remove(id: string): Promise<void>;
}
