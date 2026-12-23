import { account, AccountError, deleteAccount, signIn, signOut, signUp } from '../../account/index.ts';
import '../account.css';
import { el } from '../dom.ts';
import { button } from '../panels/panel.ts';
import type { Screen } from '../router.ts';

/** Shorter passwords are refused before anything is sent. Supabase has its own rule on top. */
const SHORTEST = 8;

/** Where people go once they are signed in: back to the company they were in, otherwise to a new run. */
let goal = '#/break';
export const rememberCompany = (): void => { if (/^#\/(run|break)\b/.test(location.hash)) goal = location.hash; };

/** Said once on the next sign-in or account screen, for example that a link is too old. */
let news = '';
export const announce = (text: string): void => { news = text; };

interface Field { name: 'email' | 'password'; label: string; autocomplete: string; hint?: string; shortest?: number }
interface Form { title: [string, string]; lead: string; submit: string; fields: Field[]; more: Node[]; send(values: Record<Field['name'], string>): Promise<void> }

const EMAIL: Field = { name: 'email', label: 'Email', autocomplete: 'email' };
const NEW: Field = { name: 'password', label: 'Password', autocomplete: 'new-password', hint: `At least ${SHORTEST} characters.`, shortest: SHORTEST };

/** What was typed last, sent or not, so that nobody types an address twice on the way from one form to the next. Never the password. */
let typed = '';

/** A form is on its way, and goes on by itself. */
let sending = false;

const link = (href: string, text: string) => el('a', { href }, text);

const page = (title: [string, string], lead: string, ...box: Node[]) => el('section', { class: 'load entry wrap' },
  el('div', {}, el('h1', { tabindex: '-1' }, title[0], el('br'), title[1]), el('p', { class: 'lead' }, lead)), el('div', { class: 'drop' }, ...box));

const form = (root: HTMLElement, { title, lead, submit, fields, more, send }: Form): void => {
  const problem = el('p', { class: 'problem', role: 'alert', hidden: !news }, news), go = el('button', { type: 'submit', class: 'btn' }, submit);
  news = '';
  const inputs = fields.map(({ name, label, autocomplete, hint, shortest }) => {
    const input = el('input', { id: name, name, type: name, autocomplete, required: true, maxlength: 200, 'aria-describedby': hint ? `${name}-hint` : false });
    if (name === 'email') {
      input.value = typed;
      input.addEventListener('input', () => { if (!sending) typed = input.value.trim(); });
    }
    return { name, input, shortest, row: el('div', { class: 'field' }, el('label', { for: name }, label), input, ...(hint ? [el('p', { class: 'agent', id: `${name}-hint` }, hint)] : [])) };
  });
  const fail = (text: string, input?: HTMLInputElement) => {
    problem.textContent = text;
    problem.hidden = false;
    (input ?? go).focus();
  };
  const box = el('form', { novalidate: true }, problem, ...inputs.map(({ row }) => row), go, el('p', { class: 'more' }, ...more));
  let busy = false;
  box.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    for (const { name, input, shortest = 1 } of inputs) {
      if (name === 'email') input.value = input.value.trim();
      if (!input.value) return fail(name === 'email' ? 'Type your email address.' : 'Type a password.', input);
      if (!input.validity.valid) return fail('Check the email address.', input);
      if (input.value.length < shortest) return fail(`The password needs at least ${shortest} characters.`, input);
    }
    const values = Object.fromEntries(inputs.map(({ name, input }) => [name, input.value])) as Record<Field['name'], string>;
    if (values.email) typed = values.email;
    busy = sending = true;
    problem.hidden = true;
    go.setAttribute('aria-disabled', 'true');
    go.textContent = 'One moment';
    try {
      await send(values);
    } catch (error) {
      if (!(error instanceof AccountError)) console.error(error);
      if (box.isConnected) fail(error instanceof AccountError ? error.message : new AccountError('').message);
    } finally {
      busy = sending = false;
      go.removeAttribute('aria-disabled');
      go.textContent = submit;
    }
  });
  root.replaceChildren(page(title, lead, box));
};

/** After an email was sent. There is nothing to do here but to open it. */
const mailSent = (root: HTMLElement, text: string, again?: () => Promise<void>): void => {
  const said = el('p', { class: 'agent', role: 'status' });
  const resend = again && button('Send it again', async () => {
    resend!.setAttribute('aria-disabled', 'true');
    said.textContent = await again().then(() => 'Sent again.', error => (error as Error).message);
    resend!.removeAttribute('aria-disabled');
  }, 'quiet');
  root.replaceChildren(page(['Check your', 'email.'], text,
    el('h2', {}, typed), el('p', {}, 'Nothing there? Look in the spam folder.'), ...(resend ? [resend, said] : []),
    el('p', { class: 'more' }, link('#/sign-in', 'Back to sign in'))));
  root.querySelector('h1')!.focus();
};

const confirmFirst = (root: HTMLElement) =>
  mailSent(root, 'Open the link in it, and your account is ready.', () => account!.confirmAgain(typed));

/** For people without an account, or signed out. Whoever is signed in goes on to the company. */
const out = (draw: (root: HTMLElement, signal: AbortSignal) => void): Screen => (root, signal) => {
  if (account?.user) return location.replace(goal);
  draw(root, signal);
  // On a slow network it turns out later that somebody is signed in.
  account?.watch(() => { if (account?.user && !sending) location.replace(goal); }, signal);
};

export const signInScreen = out((root, signal) => form(root, {
  title: ['Welcome', 'back.'], lead: 'Your saved runs are waiting.', submit: 'Sign in',
  fields: [EMAIL, { name: 'password', label: 'Password', autocomplete: 'current-password' }],
  more: [link('#/forgot', 'Forgot your password?'), link('#/sign-up', 'Create account')],
  async send({ email, password }) {
    try {
      await signIn(email, password);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AccountError && error.code === 'email_not_confirmed') return confirmFirst(root);
      throw error;
    }
    if (!signal.aborted) location.hash = goal;
  },
}));

export const signUpScreen = out((root, signal) => form(root, {
  title: ['Keep your', 'runs.'], lead: 'With an account your saved runs are there on every device.', submit: 'Create account',
  fields: [EMAIL, NEW], more: [link('#/sign-in', 'I have an account')],
  async send({ email, password }) {
    const how = await signUp(email, password);
    if (signal.aborted) return;
    if (how === 'in') location.hash = goal;
    else confirmFirst(root);
  },
}));

export const forgotScreen: Screen = (root, signal) => {
  typed ||= account?.user?.email ?? '';
  form(root, {
    title: ['A new', 'password.'], lead: 'We send you a link. It leads to a new password.', submit: 'Send the link',
    fields: [EMAIL], more: [account?.user ? link('#/account', 'Back') : link('#/sign-in', 'Back to sign in')],
    async send({ email }) {
      await account!.forgot(email);
      if (!signal.aborted) mailSent(root, 'If there is an account with this address, a link is on its way.');
    },
  });
};

/** The link from the email has signed the visitor in already. */
export const newPasswordScreen: Screen = (root, signal) => {
  if (!account?.user) return location.replace('#/forgot');
  form(root, {
    title: ['Choose a new', 'password.'], lead: account.user.email, submit: 'Save password', fields: [{ ...NEW, label: 'New password' }],
    more: [link(goal, 'Keep the old one')],
    async send({ password }) {
      await account!.setPassword(password);
      if (!signal.aborted) location.hash = goal;
    },
  });
};

/** Leaves for good, if the password is right. */
export const deleteScreen: Screen = (root, signal) => {
  if (!account?.user) return location.replace('#/sign-in');
  const { id, email } = account.user, now = new AbortController(), here = AbortSignal.any([signal, now.signal]);
  // Somebody else signed in in another tab. The page has to name them, not the person before.
  account.watch(() => {
    if (sending || account?.user?.id === id) return;
    now.abort();
    void deleteScreen(root, signal);
  }, here);
  form(root, {
    title: ['Delete your', 'account?'], lead: `${email} and all runs saved in this account are deleted for good. Runs you saved in this browser without an account stay.`, submit: 'Delete for good',
    fields: [{ name: 'password', label: 'Password', autocomplete: 'current-password' }],
    more: [link('#/account', 'Keep it'), link('#/forgot', 'Forgot your password?')],
    async send({ password }) {
      if (account?.user?.id !== id) return location.reload();
      const back = root.querySelector<HTMLElement>('.more')!;
      try {
        await deleteAccount(password, () => {
          if (here.aborted) return false; // "Keep it" was the last word
          back.hidden = true; // from here on there is no way back
          return true;
        });
      } catch (error) {
        if (!here.aborted && account?.user?.id !== id) return location.reload(); // somebody else came meanwhile
        back.hidden = false;
        throw error;
      }
    },
  });
};

export const accountScreen: Screen = root => {
  if (!account?.user) return location.replace('#/sign-in');
  const leave = button('Sign out', async () => {
    leave.setAttribute('aria-disabled', 'true');
    await signOut();
    typed = '';
    goal = '#/break';
    location.hash = '#/';
  });
  const said = news;
  news = '';
  root.replaceChildren(page(['Your', 'account.'], account.user.email, ...(said ? [el('p', { class: 'problem', role: 'alert' }, said)] : []),
    el('h2', {}, 'Saved runs stay'), el('p', {}, 'Runs in your account wait there for you. Runs you saved in this browser without an account stay in this browser. A run that is open and not saved is removed when you sign out.'),
    el('div', { class: 'ways' }, leave, el('a', { class: 'btn quiet', href: '#/forgot' }, 'Change password')),
    el('p', { class: 'more' }, link('#/delete-account', 'Delete account'))));
};
