// Cloudflare Turnstile: the "are you human" check on the signed-out screen.
//
// Supabase verifies the token this produces (once CAPTCHA protection is turned
// on in the dashboard) for sign-in, sign-up and password reset. Each token
// works once, so reset after every request.

import { TURNSTILE_SITE_KEY } from './config.js';

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const WAIT_MS = 10000;

let widgetId = null;
let token = null;
let started = false;
let waiting = [];

function setToken(next) {
  token = next;
  if (!next) return;
  waiting.forEach((resolve) => resolve(next));
  waiting = [];
}

/** Load and show the widget. Safe to call more than once. */
export function startCaptcha() {
  if (started) return;
  started = true;

  const script = document.createElement('script');
  script.src = SCRIPT;
  script.onload = () => {
    widgetId = window.turnstile.render('#auth-captcha', {
      sitekey: TURNSTILE_SITE_KEY,
      theme: 'light',
      size: 'flexible',
      // Stays out of sight unless the visitor actually has to click something.
      appearance: 'interaction-only',
      callback: setToken,
      'expired-callback': () => setToken(null),
      'error-callback': () => setToken(null),
    });
  };
  script.onerror = () => {
    console.error('Could not load Turnstile');
    script.remove();
    started = false; // allow another try
  };
  document.head.append(script);
}

/** Resolves to a token, or null if the check hasn't passed in time. */
export function getCaptchaToken() {
  startCaptcha();
  if (token) return Promise.resolve(token);
  return new Promise((resolve) => {
    waiting.push(resolve);
    setTimeout(() => resolve(null), WAIT_MS);
  });
}

export function resetCaptcha() {
  token = null;
  if (widgetId !== null) window.turnstile.reset(widgetId);
}
