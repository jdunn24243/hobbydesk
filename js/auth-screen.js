// The signed-out screen. One form that changes shape for each step:
// sign in, create account, forgot password, email sent, set new password.

import { getCaptchaToken, resetCaptcha } from './captcha.js';

const $ = (id) => document.getElementById(id);

const MIN_PASSWORD = 8;

const MODES = {
  signin: {
    title: null, email: true, password: 'current-password', passwordLabel: 'Password',
    submit: 'Sign in', busy: 'Signing in…', links: ['signup', 'forgot'],
  },
  signup: {
    title: 'Create account', email: true, password: 'new-password',
    passwordLabel: `Password (${MIN_PASSWORD}+ characters)`,
    submit: 'Create account', busy: 'Creating…', links: ['signin'], accessKey: true,
  },
  forgot: {
    title: 'Reset password', email: true, password: null,
    submit: 'Send reset link', busy: 'Sending…', links: ['signin'],
  },
  sent: {
    title: 'Check your email', email: false, password: null,
    submit: null, links: ['signin'],
  },
  newPassword: {
    title: 'Set new password', email: false, password: 'new-password',
    passwordLabel: `New password (${MIN_PASSWORD}+ characters)`,
    submit: 'Save password', busy: 'Saving…', links: ['cancel'],
  },
};

let mode = 'signin';

export const isShowing = (name) => mode === name;

export function showMode(next, { note = '', error = '' } = {}) {
  mode = next;
  const view = MODES[next];

  $('auth-title').textContent = view.title ?? '';
  $('auth-title').hidden = !view.title;
  $('auth-note').textContent = note;
  $('auth-note').hidden = !note;
  $('auth-fields').hidden = !view.email && !view.password;
  $('auth-key-field').hidden = !view.accessKey;
  $('auth-email-field').hidden = !view.email;
  $('auth-password-field').hidden = !view.password;
  if (view.password) {
    $('auth-password').autocomplete = view.password;
    $('auth-password-label').textContent = view.passwordLabel;
  }
  $('auth-password').value = '';
  $('auth-error').textContent = error;
  $('auth-submit').hidden = !view.submit;
  $('auth-submit').textContent = view.submit ?? '';
  $('auth-submit').disabled = false;
  for (const link of document.querySelectorAll('[data-auth-link]')) {
    link.hidden = !view.links.includes(link.dataset.authLink);
  }
}

/**
 * Wire the form to the auth functions.
 * @param auth the functions from auth.js
 * @param onPasswordSaved called after a new password is stored
 */
export function initAuthScreen(auth, onPasswordSaved) {
  for (const link of document.querySelectorAll('[data-auth-link]')) {
    link.addEventListener('click', () => {
      const target = link.dataset.authLink;
      if (target === 'cancel') auth.signOut();
      else showMode(target);
    });
  }

  $('auth-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const view = MODES[mode];
    if (!view.submit || $('auth-submit').disabled) return;

    const email = $('auth-email').value.trim();
    const password = $('auth-password').value;
    const accessKey = $('auth-key').value.trim();
    const fail = (text) => { $('auth-error').textContent = text; };
    fail('');

    if (view.email && !email) return fail('Enter your email.');
    if (view.password && !password) return fail('Enter your password.');
    if (view.password === 'new-password' && password.length < MIN_PASSWORD) {
      return fail(`Use at least ${MIN_PASSWORD} characters.`);
    }
    if (view.accessKey && !accessKey) return fail('Enter your access key.');

    const submittedMode = mode;
    $('auth-submit').disabled = true;
    $('auth-submit').textContent = view.busy;

    // Setting a new password happens signed in, so it needs no human check.
    let captcha = null;
    if (submittedMode !== 'newPassword') {
      captcha = await getCaptchaToken();
      if (mode !== submittedMode) return;
      if (!captcha) {
        $('auth-submit').disabled = false;
        $('auth-submit').textContent = view.submit;
        return fail("Couldn't verify you're human yet. Try again.");
      }
    }

    const actions = {
      signin: () => auth.signIn(email, password, captcha),
      signup: () => auth.signUp(email, password, captcha, accessKey),
      forgot: () => auth.sendPasswordReset(email, captcha),
      newPassword: () => auth.updatePassword(password),
    };
    const { error } = await actions[submittedMode]();
    if (captcha) resetCaptcha(); // the token is spent either way

    // The screen may have moved on while we waited.
    if (mode !== submittedMode) return;
    $('auth-submit').disabled = false;
    $('auth-submit').textContent = view.submit;
    if (error) return fail(error);

    $('auth-password').value = '';
    // Worded so it never reveals whether an address already has an account.
    if (submittedMode === 'signup') {
      showMode('sent', { note: `If ${email} is new here, we sent it a link. Open it to confirm your account.` });
    } else if (submittedMode === 'forgot') {
      showMode('sent', { note: `If ${email} has an account, we sent it a link to set a new password.` });
    } else if (submittedMode === 'newPassword') {
      onPasswordSaved();
    }
  });
}
