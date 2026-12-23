import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './styles.css';
import './story.css';
import { type Choice, companies } from '../companies/index.ts';
import { real, recorded } from './agents.ts';
import { startRouter } from './router.ts';
import { companyScreen } from './screens/company.ts';
import { ownLogScreen } from './screens/own-log.ts';
import { startScreen } from './screens/start.ts';

const run = (one: Choice) => [`/run${one.path}`, companyScreen(false, one)] as const;
const breakIt = (one: Choice) => [`/break${one.path}`, companyScreen(true, one)] as const;

startRouter(document.querySelector<HTMLElement>('#screen')!, {
  '/': startScreen,
  ...Object.fromEntries([...[...companies, ...real].flatMap(one => [breakIt(one), run(one)]), ...recorded.map(run)]),
  '/log': ownLogScreen,
});
