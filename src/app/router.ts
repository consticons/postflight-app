/** Draws one screen into `root`. `signal` aborts when the visitor leaves the screen. */
export type Screen = (root: HTMLElement, signal: AbortSignal) => void;

/** Hash routes, so that a reload works in any folder. An unknown route shows the first screen. */
export function startRouter(root: HTMLElement, routes: Record<string, Screen> & { '/': Screen }): void {
  let leaving = new AbortController();
  const show = () => {
    leaving.abort();
    leaving = new AbortController();
    root.replaceChildren();
    scrollTo(0, 0);
    const path = location.hash.slice(1).replace(/(.)\/$/, '$1') || '/';
    (Object.hasOwn(routes, path) ? routes[path]! : routes['/'])(root, leaving.signal);
  };
  addEventListener('hashchange', () => {
    show();
    // The link that led here is gone, so the keyboard goes on from the heading of the new screen.
    const heading = root.querySelector('h1');
    heading?.setAttribute('tabindex', '-1');
    heading?.focus();
  });
  show();
}
