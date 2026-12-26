// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/double-tap.js — the second tap of a double tap presses nothing
//
//  Else it answers what he has not read: every delete asks twice, and «نعم، احذف» stands where «حذف» stood. So for DOUBLE_TAP_MS a tap of a
//  finger or a mouse presses nothing:
//  - NEAR his last tap, when that tap took something away (a window that closed, the page that he left for another one): what stands at that
//    spot now is not what he tapped. Everything else takes his next tap at once: the tabs, a card further away, scrolling.
//    e.g. a tap on a tile at 0 ms, its page is there at 30 ms: a tap on a tab at 90 ms opens the page of the tab, and one where the tile was
//    presses nothing until 400 ms.
//  - ANYWHERE, when a window or a notice comes up, from the moment it stands there, whenever he tapped last: a finger that was on its way to
//    what stood at that spot lands on it before he has seen it.
//    e.g. the word that his session ended comes up 3 seconds after his last tap, at 3000 ms: it takes no tap until 3400 ms.
//  ! A finger that comes down on what rests makes it rest DOUBLE_TAP_MS from then: a finger that goes on tapping one spot presses nothing
//    until it has waited that long, however many questions come under it.
//    e.g. taps at 0, 150, 300 and 450 ms on «حذف»: the first one opens the question, and nothing takes a tap until 850 ms.
//  ! With the keyboard of a phone what he sees moves under his finger, as it goes with a window or comes back with the cursor: the spot of his
//    tap says nothing then, so nothing takes a tap anywhere.
//  The keyboard goes on taking what he types, and so does the box that has the cursor.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. HIS LAST TAP
//    2. WHAT RESTS
//    3. WHO TELLS IT
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. HIS LAST TAP
// ──────────────────────────────────────────────────────────────────────
// A phone takes two taps for one double tap within 300 ms, and an iPhone within 45 pixels. The rest of the time is for a slow finger.
const DOUBLE_TAP_MS = 400;
const NEAR_PX       = 40;

let lastTap      = { at: -Infinity, x: 0, y: 0 };   // when, on the clock of performance.now(), and where on the screen
let isByFinger   = false;   // of a finger, not of a mouse
let hadKeyboard  = false;   // the keyboard of the phone stood there when that finger came down

const tapOf = ({ clientX, clientY }, at) => ({ at, x: clientX, y: clientY });

// Under a finger the keyboard stands there as long as the cursor is in a box.
const hasKeyboard = () => isByFinger && document.activeElement?.matches?.('input, textarea') === true;

// ──────────────────────────────────────────────────────────────────────
//  2. WHAT RESTS
// ──────────────────────────────────────────────────────────────────────
const RESTING = 'resting';       // the look of the page while nothing on it takes a tap (app.css)
const SPOT    = 'tapped-spot';   // the look of what lies over the spot of his last tap (app.css)

// begin() puts something to rest, end() wakes it. → { isOn(), until(moment, now): it rests until then, or longer when it does already }
function makeRest(begin, end) {
  let timer  = null;   // null while it takes taps
  let endsAt = 0;
  const wake = () => { timer = null; end(); };
  return {
    isOn: () => timer !== null,
    until: (moment, now) => {
      const isLonger = moment > now && (timer === null || moment > endsAt);
      if (isLonger) {
        clearTimeout(timer);
        timer = setTimeout(wake, moment - now);
        endsAt = moment;
        begin();
      }
    },
  };
}

const wholePage = makeRest(() => document.body.classList.add(RESTING), () => document.body.classList.remove(RESTING));

// An empty thing that lies over the spot of his last tap, over every window too, and takes whatever comes down there.
// ! It hears the press itself: an iPhone gives a tap on what hears none to the nearest button, up to 15 pixels away. And the cursor stays in
//   its box.
function makeCover() {
  const cover = document.createElement('div');
  cover.className = SPOT;
  cover.addEventListener('mousedown', (event) => event.preventDefault());
  return cover;
}

let cover = null;   // made with the first tap that needs it

function coverSpot() {
  cover ??= makeCover();
  const side = `${2 * NEAR_PX}px`;
  Object.assign(cover.style, { left: `${lastTap.x - NEAR_PX}px`, top: `${lastTap.y - NEAR_PX}px`, width: side, height: side });
  if (!cover.isConnected) {
    document.body.append(cover);
  }
}

const spot = makeRest(coverSpot, () => cover.remove());

// ──────────────────────────────────────────────────────────────────────
//  3. WHO TELLS IT
// ──────────────────────────────────────────────────────────────────────
// Hears every click of the document, before whoever acts on it. A finger or a mouse says how many presses its click is, a key says 0: two
// presses of a key are two presses of a person.
export function noteTap(event, now = performance.now()) {
  if (event.detail > 0) {
    lastTap = tapOf(event, now);
  }
}

// Hears every finger or mouse button that comes down, on whatever it is. On what rests its tap may make no click at all (an iPhone makes one
// only on what can be pressed), so that rest is made longer here.
export function noteFingerDown(event, now = performance.now()) {
  isByFinger = event.pointerType !== 'mouse';
  hadKeyboard = hasKeyboard();
  const isOnRest = wholePage.isOn() || event.target === cover;
  if (isOnRest) {
    lastTap = tapOf(event, now);
    (wholePage.isOn() ? wholePage : spot).until(now + DOUBLE_TAP_MS, now);
  }
}

// Called where something went from under his finger (ui/windows.js: a window that closed, all of them when another page opens): what stands there
// now rests until DOUBLE_TAP_MS after the last tap, and not at all when no tap came that shortly before.
export function restAfterTap(now = performance.now()) {
  const isMoving = hadKeyboard || hasKeyboard();
  (isMoving ? wholePage : spot).until(lastTap.at + DOUBLE_TAP_MS, now);
}

// Called for what comes up, a window or a notice (ui/windows.js): nothing takes a tap for DOUBLE_TAP_MS from now.
export const restAsNew = (now = performance.now()) => wholePage.until(now + DOUBLE_TAP_MS, now);

// The browser's document hears every tap from the moment this file is read. (A unit test reads it without a document.)
if (typeof document !== 'undefined') {
  document.addEventListener('click', noteTap, true);
  document.addEventListener('pointerdown', noteFingerDown, true);
}

// ════════════════════════════ END OF FILE ════════════════════════════
