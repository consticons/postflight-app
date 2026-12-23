import { planMap, type Wish } from './netsize.ts';

// Finding the places takes a moment. Here it does not hold up the page.
addEventListener('message', ({ data }: MessageEvent<Wish>) => postMessage(planMap(data)));
