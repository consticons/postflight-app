/** Draws one screen into `root`, at once or as soon as it has what it saved. `signal` aborts when the visitor leaves. */
export type Screen = (root: HTMLElement, signal: AbortSignal) => void | Promise<void>;

/** Hash routes, so that a reload works in any folder. An unknown route shows the first screen. */
export function startRouter(root: HTMLElement, routes: Record<string, Screen> & { '/': Screen }): void {
  let leaving = new AbortController();
  const show = async () => {
    leaving.abort();
    leaving = new AbortController();
    root.replaceChildren();
    scrollTo(0, 0);
    const path = location.hash.slice(1).replace(/(.)\/$/, '$1') || '/';
    const { signal } = leaving;
    await (Object.hasOwn(routes, path) ? routes[path]! : routes['/'])(root, signal);
    return !signal.aborted;
  };
  addEventListener('hashchange', async () => {
    if (!await show()) return;
    // The link that led here is gone, so the keyboard goes on from the heading of the new screen.
    const heading = root.querySelector('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  });
  void show();
}
