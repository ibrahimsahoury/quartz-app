// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/finger.js — is his finger, or the button of his mouse, down right now?
//
//  ! A tap begins and ends on the same button. A page that is drawn anew between the two takes the button away from under his finger, and his tap
//    does nothing at all. So whatever is drawn by itself, because the server answered, waits here first (ui/pages.js).
// ══════════════════════════════════════════════════════════════════════
const LONGEST_TAP_MS = 1000;   // whoever holds it longer does not tap: he marks words, or moves the page

// → untilTapEnds(): a promise that ends when his tap has done its work, or at once when nothing is down
export function watchFinger() {
  let tap = Promise.resolve();

  function begin() {
    tap = new Promise((resolve) => {
      function end() {
        clearTimeout(timer);
        document.removeEventListener('click', end);
        document.removeEventListener('pointercancel', end);   // he moves the page, that is no tap
        resolve();
      }
      const timer = setTimeout(end, LONGEST_TAP_MS);
      document.addEventListener('click', end);
      document.addEventListener('pointercancel', end);
    });
  }

  document.addEventListener('pointerdown', begin);
  return () => tap;
}

// ════════════════════════════ END OF FILE ════════════════════════════
