// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/on-top.js — only what stands on top of the screen can be reached: by a tap, by the keyboard, and by whoever has the screen read to him
//
//  Lowest lie the page and its tabs, over them the windows, one over the other, and over all of them a notice (ui/windows.js). What lies under
//  the topmost of them is held (`inert`): else Shift+Tab goes from «حسناً» of a notice to a tab that he can't see, and Enter opens its page behind
//  the notice.
//  The locked screen lies over everything, and the browser itself holds what is under that one (screens/locked-screen.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT CAN BE REACHED
//    2. THE KEYBOARD ON «حسناً»
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT CAN BE REACHED
// ──────────────────────────────────────────────────────────────────────
// Called whenever a window or a notice came or went. ! It looks at what stands there now, and remembers nothing of before: while a notice stood
// over them one window may have closed and another one opened.
export function letTopWork() {
  const windows = [...document.getElementById('modal-root').children];
  const isUnderNotice = document.getElementById('notice-root').childElementCount > 0;
  document.querySelectorAll('.app, .tabbar').forEach((part) => { part.inert = isUnderNotice || windows.length > 0; });
  windows.forEach((layer, index) => { layer.inert = isUnderNotice || index < windows.length - 1; });
}

// ──────────────────────────────────────────────────────────────────────
//  2. THE KEYBOARD ON «حسناً»
// ──────────────────────────────────────────────────────────────────────
// «حسناً» of the notice that stands there, or null
const okButton = () => document.querySelector('#notice-root button');

// It has the keyboard again when nobody has it any more: a click beside it took it away, or it went with the locked screen that stood over it.
// ! Never from another box, e.g. that of his PIN on the locked screen.
export function backToNotice() {
  if (document.activeElement === document.body) {
    okButton()?.focus();
  }
}

// There is nothing else to go to: Tab would take his keys out of the program, into the browser's own bar. ! And to the tabs under the notice where
// the browser is too old to hold them (Safari before 15.5).
function stayOnNotice(event) {
  if (event.key === 'Tab' && event.target === okButton()) {
    event.preventDefault();
  }
}

// A key that he holds down presses again and again. ! One that was down as the notice came up, e.g. the Enter that saved his form, doesn't read it.
// And the one that reads it presses nothing else: not «حسناً» of the next notice, and not «نعم» of a question that stood under it.
let isPressedOnOk = false;   // the key that is down now came down on «حسناً»

function dropHeldKey(event) {
  const isOnOk = event.target === okButton();
  if (!event.repeat) {
    isPressedOnOk = isOnOk;
  } else if (isOnOk || isPressedOnOk) {
    event.preventDefault();
    event.stopPropagation();
  }
}

// (A unit test reads this file without a document.)
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', dropHeldKey, true);   // ! before whoever acts on that key
  document.addEventListener('keydown', stayOnNotice);
  document.addEventListener('click', backToNotice);
}

// ════════════════════════════ END OF FILE ════════════════════════════
