// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/double-tap.js — the second tap of a double tap presses nothing
//
//  What a tap made live takes no tap of a finger or a mouse for DOUBLE_TAP_MS. Else the second tap of a double tap answers what he has
//  not read: every delete asks twice, and «نعم، احذف» stands where «حذف» stood. The keyboard goes on, and so does writing in a box that
//  has the cursor.
//  - What stood under something that his tap took away (the window or the page under a window that closed, the page that he opened
//    instead of another): until DOUBLE_TAP_MS after that tap.
//    e.g. a tap at 0 ms, the page under the window that it closed is there at 20 ms: nothing takes a tap until 400 ms.
//  - A window or a notice that comes up: until DOUBLE_TAP_MS after it stood there, whenever he tapped last, because a finger that was
//    on its way to what stood at that spot lands on it before he has seen it.
//    e.g. the word that his session ended comes up 3 seconds after his last tap, at 3000 ms: it takes no tap until 3400 ms.
//  ! A finger that comes down during the rest makes it last DOUBLE_TAP_MS from then: a finger that goes on tapping one spot presses
//    nothing until it has waited that long, however many questions come under it.
//    e.g. taps at 0, 150, 300 and 450 ms on «حذف»: the first one opens the question, and nothing takes a tap until 850 ms.
// ══════════════════════════════════════════════════════════════════════

// A phone takes two taps within 300 ms for one double tap; the rest is for a slow finger.
const DOUBLE_TAP_MS = 400;
const RESTING       = 'resting';   // the look of the page while nothing on it takes a tap (app.css)

let restsFrom = -Infinity;   // when a finger or a mouse last pressed something, or something came up, on the clock of performance.now()
let restEnds  = null;        // the timer that ends the rest; null while nothing rests

// Hears every click of the document, before whoever acts on it. A finger or a mouse says how many presses its click is, a key says 0: two
// presses of a key are two presses of a person. A tap that fell into the rest pressed nothing: its finger was heard as it came down.
export function noteTap(event, now = performance.now()) {
  if (event.detail > 0 && restEnds === null) {
    restsFrom = now;
  }
}

// Hears every finger or mouse button that comes down, on whatever it is: during the rest that is the page itself, and its tap may make no
// click at all (an iPhone makes one only on what can be pressed).
export function noteFingerDown(_event, now = performance.now()) {
  if (restEnds !== null) {
    restsFrom = now;
    restAfterTap(now);
  }
}

// Called by whatever a tap made live (ui/windows.js: the page under a window that closed, the page that all windows closed for): it rests
// until DOUBLE_TAP_MS after the last tap, and not at all when no tap came that shortly before.
export function restAfterTap(now = performance.now()) {
  const leftMs = restsFrom + DOUBLE_TAP_MS - now;
  if (leftMs <= 0) {
    return;
  }
  clearTimeout(restEnds);
  document.body.classList.add(RESTING);
  restEnds = setTimeout(() => {
    document.body.classList.remove(RESTING);
    restEnds = null;
  }, leftMs);
}

// Called for what comes up, a window or a notice (ui/windows.js): it rests DOUBLE_TAP_MS from now, as after a tap in this moment.
export function restAsNew(now = performance.now()) {
  restsFrom = now;
  restAfterTap(now);
}

// The browser's document hears every tap from the moment this file is read. (A unit test reads it without a document.)
if (typeof document !== 'undefined') {
  document.addEventListener('click', noteTap, true);
  document.addEventListener('pointerdown', noteFingerDown, true);
}

// ════════════════════════════ END OF FILE ════════════════════════════
