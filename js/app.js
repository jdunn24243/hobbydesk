// Entry point: wires the signed-out screen, session handling and navigation together.

import { initNav } from './nav.js';
import { initAuthScreen, showMode, isShowing } from './auth-screen.js';
import { startCaptcha } from './captcha.js';
import { linkFailed, isRecovering, finishRecovery } from './email-link.js';

const signOutBtn = document.getElementById('sign-out-btn');

function setSignedIn(isSignedIn) {
  document.body.classList.remove('is-loading');
  document.body.classList.toggle('is-signed-in', isSignedIn);
  if (!isSignedIn) startCaptcha(); // only needed on the signed-out screen
}

initNav();

// auth.js and add-card.js pull in the Supabase library from a CDN. Load them
// dynamically so a failed download (offline, blocked network) shows a message
// instead of leaving a blank screen.
let auth;
let importer;
let dashboard;
try {
  auth = await import('./auth.js');
  const { initAddCard } = await import('./add-card.js');
  initAddCard();
  const { initEditCard } = await import('./edit-card.js');
  initEditCard();
  const { initGrading } = await import('./grading.js');
  initGrading();
  const { initCardDetail } = await import('./card-detail.js');
  initCardDetail();
  const { initSearch } = await import('./search.js');
  initSearch();
  dashboard = await import('./dashboard.js');
  dashboard.initDashboard();
  const { initExport } = await import('./export.js');
  initExport();
  importer = await import('./import.js');
  importer.initImport();
} catch (err) {
  console.error('Could not load the app scripts:', err);
  setSignedIn(false);
  showMode('signin', { error: "Couldn't load. Check your connection and refresh." });
  document.getElementById('auth-submit').disabled = true;
  auth = undefined;
}

if (auth) {
  // Supabase can re-announce the same session (token refresh, tab refocus),
  // so only reload the dashboard when the signed-in user actually changes.
  let loadedForUser = null;

  function handleSession(session) {
    if (session && isRecovering()) {
      // A reset link signs the person in; hold them here until they pick a password.
      setSignedIn(false);
      // Don't redraw on repeat events; it would wipe what's being typed.
      if (!isShowing('newPassword')) showMode('newPassword');
    } else if (session) {
      setSignedIn(true);
      if (session.user.id !== loadedForUser) {
        loadedForUser = session.user.id;
        importer.setImportUser(session.user.id);
        dashboard.refreshDashboard();
      }
    } else if (loadedForUser) {
      // Signed out: start fresh so nothing from this account stays on screen
      // for the next person who signs in on this device.
      window.location.reload();
    } else {
      // Also reached by "Cancel" on the new-password step.
      if (isRecovering()) {
        finishRecovery();
        showMode('signin');
      }
      setSignedIn(false);
    }
  }

  let currentSession = null;
  initAuthScreen(auth, () => {
    finishRecovery();
    handleSession(currentSession);
  });

  if (linkFailed) {
    showMode('signin', { error: 'That link has expired or was already used. Request a new one.' });
  } else {
    showMode('signin');
  }

  signOutBtn.addEventListener('click', auth.signOut);

  auth.watchSession((session) => {
    currentSession = session;
    handleSession(session);
  });
}
