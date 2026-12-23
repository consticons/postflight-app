import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import './styles.css';
import './story.css';
import './net.css';
import './account.css';
import './sizes.css';
import { account, connect } from '../account/index.ts';
import { type Choice, companies } from '../companies/index.ts';
import { real, recorded } from './agents.ts';
import { el } from './dom.ts';
import { type Screen, startRouter } from './router.ts';
import { accountScreen, announce, deleteScreen, forgotScreen, newPasswordScreen, rememberCompany, signInScreen, signUpScreen } from './screens/account.ts';
import { companyScreen } from './screens/company.ts';
import { ownLogScreen } from './screens/own-log.ts';
import { startScreen } from './screens/start.ts';

const run = (one: Choice) => [`/run${one.path}`, companyScreen(false, one)] as const;
const breakIt = (one: Choice) => [`/break${one.path}`, companyScreen(true, one)] as const;

/** Where the links in our emails lead: this page, in whatever folder it lives. */
const home = location.origin + location.pathname;

const arrived = await connect(home).catch(error => { console.error(error); return undefined; }); // the app works without an account
if (arrived) {
  if (arrived.to === 'failed') announce(arrived.error);
  // The tokens of the link must not stay in the address.
  history.replaceState(null, '', home + { in: '#/break', reset: '#/new-password', failed: account?.user ? '#/account' : '#/sign-in' }[arrived.to]);
}

const signs: Record<string, Screen> = account ? {
  '/sign-in': signInScreen, '/sign-up': signUpScreen, '/forgot': forgotScreen, '/new-password': newPasswordScreen, '/account': accountScreen, '/delete-account': deleteScreen,
} : {};

if (account) {
  const me = el('a', { class: 'me' });
  const show = () => {
    const { user } = account!;
    me.href = user ? '#/account' : '#/sign-in';
    me.textContent = user ? user.email : 'Sign in';
    me.classList.toggle('out', !user);
  };
  show();
  account.watch(show);
  document.querySelector('header')!.append(me);
}

addEventListener('hashchange', rememberCompany);
rememberCompany();
startRouter(document.querySelector<HTMLElement>('#screen')!, {
  '/': startScreen,
  ...Object.fromEntries([...[...companies, ...real].flatMap(one => [breakIt(one), run(one)]), ...recorded.map(run)]),
  '/log': ownLogScreen,
  ...signs,
});
