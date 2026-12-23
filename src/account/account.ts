import type { Store } from '../storage/store.ts';

export interface User { id: string; email: string; runs: Store }

/** What a sign-in service has to do. Everything that fails does so with an `AccountError`. */
export interface Account {
  /** Who is signed in. */
  readonly user: User | undefined;
  /** Calls back whenever somebody else, or nobody, is signed in. */
  watch(changed: () => void, signal?: AbortSignal): void;
  /** `mail` if the address has to be confirmed first. */
  signUp(email: string, password: string): Promise<'in' | 'mail'>;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Sends the link that confirms the address once more. */
  confirmAgain(email: string): Promise<void>;
  /** Sends a link that leads to a new password. Does not say whether there is an account. */
  forgot(email: string): Promise<void>;
  setPassword(password: string): Promise<void>;
  /**
   * Deletes the account of whoever is signed in and the runs in it, if the password is right. Signs out.
   * `last` is asked right before the step that cannot be undone. If it says no, the account stays.
   */
  deleteAccount(password: string, last: () => boolean): Promise<void>;
}

/** Its message is meant for the visitor. */
export class AccountError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(WORDS[code] ?? 'That did not work. Try again in a moment.');
    this.code = code;
  }
}

const WORDS: Record<string, string> = {
  invalid_credentials: 'Email and password do not fit together.',
  email_not_confirmed: 'This address is not confirmed yet. Open the link in our email first.',
  user_already_exists: 'There is an account with this address already. Sign in instead.',
  email_exists: 'There is an account with this address already. Sign in instead.',
  email_address_invalid: 'This email address is not accepted.',
  email_address_not_authorized: 'We cannot send an email to this address yet.',
  validation_failed: 'Check the email address.',
  weak_password: 'This password is too easy to guess. Choose a longer one.',
  same_password: 'This is your old password. Choose another one.',
  signup_disabled: 'New accounts are not possible right now.',
  user_banned: 'This account is locked.',
  over_email_send_rate_limit: 'Too many emails for now. Try again later.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes.',
  reauthentication_needed: 'Your sign-in is too old for that. Ask for a new link.',
  session_not_found: 'You are not signed in any more. Ask for a new link.',
  otp_expired: 'This link does not work any more.',
  delete_failed: 'Your account could not be deleted. Nothing has changed.',
  kept: 'Your account was not deleted.',
  offline: 'No answer. Check your connection and try again.',
};

/** Where a link from an email leads. The address of the app then ends with what the sign-in service has to say. */
export interface Arrival { tokens?: { access_token: string; refresh_token: string }; reset: boolean; error?: string }

/** Reads the end of the address (`location.hash`). Nothing if it is one of our own routes. */
export function readArrival(hash: string): Arrival | undefined {
  if (hash.startsWith('#/')) return undefined;
  const said = new URLSearchParams(hash.slice(1)), access_token = said.get('access_token'), refresh_token = said.get('refresh_token');
  const reset = said.get('type') === 'recovery';
  if (access_token && refresh_token) return { tokens: { access_token, refresh_token }, reset };
  const error = said.get('error_code') ?? said.get('error');
  return error ? { reset, error } : undefined;
}
