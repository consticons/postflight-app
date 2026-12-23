import assert from 'node:assert/strict';
import test from 'node:test';
import { AccountError, readArrival } from '../../src/account/account.ts';
import { runTitle } from '../../src/app/panels/saved.ts';

test('the links in the emails are told apart from our own routes', () => {
  for (const ours of ['', '#', '#/', '#/break', '#/run/support', '#access_token=a', '#nothing=1']) assert.equal(readArrival(ours), undefined, ours);
  const tokens = { access_token: 'a', refresh_token: 'b' };
  assert.deepEqual(readArrival('#access_token=a&expires_in=3600&refresh_token=b&type=signup'), { tokens, reset: false });
  assert.deepEqual(readArrival('#access_token=a&refresh_token=b&type=recovery'), { tokens, reset: true });
  assert.deepEqual(readArrival('#error=access_denied&error_code=otp_expired&error_description=x'), { reset: false, error: 'otp_expired' });
  assert.deepEqual(readArrival('#error=server_error'), { reset: false, error: 'server_error' });
});

test('an error always has words for the visitor', () => {
  assert.match(new AccountError('invalid_credentials').message, /do not fit/);
  assert.match(new AccountError('something new').message, /did not work/);
});

test('a saved run says what it is', () => {
  const none = { mistake: undefined, cause: undefined, allRight: false };
  assert.equal(runTitle('Orders', { ...none, own: false }), 'Orders, example');
  assert.equal(runTitle('Orders', { ...none, own: true }), 'Orders, no mistake');
  assert.equal(runTitle('Support', { ...none, own: true, mistake: { step: 'rule', result: 1 }, allRight: true }), 'Support, rule changed, repaired');
});
