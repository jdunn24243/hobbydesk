// Authentication: accounts, passwords, and watching the session.

import { supabase } from './supabase-client.js';

// Where the links in confirmation and reset emails bring people back to.
// Supabase only honors it if it matches the project's Redirect URLs list.
const appUrl = () => window.location.origin + window.location.pathname;

// Turn a Supabase error into a message that is safe and useful to show.
function message(error, fallback) {
  // Sent by the sign-up check in db/005_access_key.sql.
  if (error.message === 'invalid_access_key') return "That access key isn't right.";
  switch (error.code) {
    case 'invalid_credentials':
      return 'Email or password is incorrect.';
    case 'email_not_confirmed':
      return 'Confirm your email first. Check your inbox for the link.';
    case 'signup_disabled':
      return "New accounts aren't open yet.";
    case 'weak_password':
      return 'Choose a stronger password.';
    case 'same_password':
      return 'Use a password different from your old one.';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'Check that your email address is correct.';
    case 'captcha_failed':
      return "Couldn't verify you're human. Try again.";
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many tries. Wait a few minutes and try again.';
    default:
      console.error('Auth request failed:', error);
      return fallback;
  }
}

const result = (error, fallback) => ({ error: error ? message(error, fallback) : null });

/** Each function resolves to { error }, where error is null on success. */
export async function signIn(email, password, captchaToken) {
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken },
  });
  return result(error, "Couldn't sign in. Check your connection and try again.");
}

export async function signUp(email, password, captchaToken, accessKey) {
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: appUrl(), captchaToken, data: { access_key: accessKey } },
  });
  return result(error, "Couldn't create the account. Try again.");
}

export async function sendPasswordReset(email, captchaToken) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: appUrl(),
    captchaToken,
  });
  return result(error, "Couldn't send the email. Try again.");
}

export async function updatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  return result(error, "Couldn't save the password. Try again.");
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) console.error('Sign-out failed:', error);
}

/**
 * Call `callback(session)` once with the current session (null if signed
 * out) and again whenever the user signs in or out.
 */
export function watchSession(callback) {
  // onAuthStateChange fires INITIAL_SESSION right after subscribing, so one
  // listener covers both the first check and every later change.
  supabase.auth.onAuthStateChange((_event, session) => callback(session));
}
