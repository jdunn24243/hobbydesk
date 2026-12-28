// What kind of email link (if any) opened the app.
//
// This must be read before the Supabase client is created, because the client
// consumes the link and removes it from the address bar. supabase-client.js
// imports this module first for that reason.

const params = new URLSearchParams(window.location.hash.slice(1));
const RECOVERY_KEY = 'hobbydesk:recovering';

// Remembered for this tab, so a refresh doesn't skip the "new password" step.
if (params.get('type') === 'recovery') sessionStorage.setItem(RECOVERY_KEY, '1');

/** True if the link was expired or already used. */
export const linkFailed = params.has('error_description');

export const isRecovering = () => sessionStorage.getItem(RECOVERY_KEY) === '1';
export const finishRecovery = () => sessionStorage.removeItem(RECOVERY_KEY);
