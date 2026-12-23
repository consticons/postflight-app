import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './styles.css';
import './story.css';
import { companies } from '../companies/index.ts';
import { startRouter } from './router.ts';
import { companyScreen } from './screens/company.ts';
import { ownLogScreen } from './screens/own-log.ts';
import { startScreen } from './screens/start.ts';

startRouter(document.querySelector<HTMLElement>('#screen')!, {
  '/': startScreen,
  ...Object.fromEntries(companies.flatMap(one => [
    [`/break${one.path}`, companyScreen(true, one)],
    [`/run${one.path}`, companyScreen(false, one)],
  ])),
  '/log': ownLogScreen,
});
