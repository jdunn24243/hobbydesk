// Screen navigation: hub and spoke. The dashboard is home; other screens
// push in over it and pop back out. Screens can stack more than one deep
// (dashboard > search > card).

// Ids of the open screens above the dashboard, bottom to top.
const stack = [];

const SLIDE_SCREENS = [
  'screen-add-card',
  'screen-import',
  'screen-search',
  'screen-card',
  'screen-edit',
  'screen-grading',
];

// Screens that grow out of the button that opened them, over a dashboard that
// stays put. The rest slide in from the side.
const GROW_SCREENS = ['screen-add-card', 'screen-search'];

// Remember where the button sits, so the screen can expand from it and shrink
// back into it. Read at tap time, before anything has moved.
function setGrowOrigin(id, button) {
  const screen = document.getElementById(id);
  const from = button.getBoundingClientRect();
  const to = screen.parentElement.getBoundingClientRect();
  screen.style.setProperty('--from-top', `${from.top - to.top}px`);
  screen.style.setProperty('--from-right', `${to.right - from.right}px`);
  screen.style.setProperty('--from-bottom', `${to.bottom - from.bottom}px`);
  screen.style.setProperty('--from-left', `${from.left - to.left}px`);
}

// Derive every screen's classes from the stack so they can never disagree.
function applyStack() {
  document
    .getElementById('screen-dashboard')
    .classList.toggle('is-pushed', stack.length > 0 && !GROW_SCREENS.includes(stack[0]));

  for (const id of SLIDE_SCREENS) {
    const index = stack.indexOf(id);
    const el = document.getElementById(id);
    el.classList.toggle('is-active', index !== -1);
    el.classList.toggle('is-pushed', index !== -1 && index < stack.length - 1);
  }
}

export function pushScreen(id) {
  if (stack[stack.length - 1] === id) return;
  stack.push(id);
  history.pushState({ depth: stack.length }, '');
  applyStack();
  document.dispatchEvent(new CustomEvent('screen:push', { detail: id }));
}

// A screen to open once we're back on the dashboard.
let pendingPush = null;

/**
 * Open a screen straight from the dashboard. On a computer the dashboard's
 * sidebar stays clickable while another screen is open, so close that first.
 */
function openFromHome(id) {
  if (stack.length === 0) return pushScreen(id);
  if (stack.length === 1 && stack[0] === id) return;
  pendingPush = id;
  history.go(-stack.length);
}

/** Go back one screen (same as the back button). */
export function goBack() {
  if (stack.length === 0) return; // never navigate away from the app
  history.back();
}

/** Go back until the given screen is on top (e.g. after deleting a card). */
export function popTo(id) {
  const steps = stack.length - 1 - stack.indexOf(id);
  if (stack.indexOf(id) === -1 || steps <= 0) return;
  history.go(-steps);
}

export function initNav() {
  // So the very first history entry has a known depth.
  history.replaceState({ depth: 0 }, '');

  document.querySelectorAll('[data-push]').forEach((el) => {
    const open = el.closest('#screen-dashboard') ? openFromHome : pushScreen;
    el.addEventListener('click', () => {
      const id = el.dataset.push;
      if (GROW_SCREENS.includes(id)) setGrowOrigin(id, el);
      open(id);
    });
  });

  document.querySelectorAll('[data-back]').forEach((el) => {
    el.addEventListener('click', goBack);
  });

  // Browser back button / Android back gesture / iOS edge swipe. The history
  // entry we land on says how many screens should remain open.
  window.addEventListener('popstate', (event) => {
    const depth = event.state?.depth ?? 0;
    if (depth < stack.length) {
      stack.length = depth;
      applyStack();
    }
    if (pendingPush && stack.length === 0) {
      const id = pendingPush;
      pendingPush = null;
      pushScreen(id);
    }
  });
}
