// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/finger.js — is his finger, or the button of his mouse, down right now?
//
//  ! A tap begins and ends on the same button. A page that is drawn anew between the two takes the button away from under his finger, and his tap
//    does nothing at all. So whatever is drawn by itself, because the server answered, waits here first (ui/pages.js).
//  ! It waits as long as he holds it: a mouse presses a button after two seconds as well as after a tenth of one, and a card that he drags has to
//    find its place. What ends the wait is what the browser tells: the click, the lift, that his finger moves the page (pointercancel), or that he
//    went to another program (blur). Time alone ends it only where nothing was told.
//  ! What the browser tells of one finger says nothing of another one that is still down: the wait ends with the last of them.
// ══════════════════════════════════════════════════════════════════════
const CLICK_COMES_MS  = 1000;        // on a busy phone the click comes some moments after the lift. After this long none will: he marked words
const LONGEST_HOLD_MS = 10 * 1000;   // the word that he let go was lost

// → untilTapEnds(): a promise that ends when his tap has done its work, or at once when nothing is down, or what he pressed is gone already
export function watchFinger() {
  const down  = new Map();           // pointerId → what it came down on: every finger that is down now
  let pressed = null;                // what his last finger came down on
  let tap     = Promise.resolve();   // ends with his tap
  let endTap  = null;                // ends it; null while nothing is down
  let timer   = null;

  // ! What is gone from the page has nothing to keep, and its lift may never be told.
  const isAnyDown = () => [...down.values()].some((target) => target.isConnected);

  function end() {
    clearTimeout(timer);
    down.clear();
    endTap?.();
    endTap = null;
  }

  function endIn(ms) {
    clearTimeout(timer);
    timer = setTimeout(end, ms);
  }

  // A second finger, or a second tap before the click of the first one: whoever waits for the first waits for this one too.
  function begin({ pointerId, target }) {
    down.set(pointerId, target);
    pressed = target;
    if (endTap === null) {
      tap = new Promise((resolve) => { endTap = resolve; });
    }
    endIn(LONGEST_HOLD_MS);
  }

  // work: what to do when this was the last finger
  const lift = (work) => ({ pointerId }) => {
    down.delete(pointerId);
    if (!isAnyDown()) {
      work();
    }
  };

  // ! The window hears them after everybody else, so a tap has done its work by then, e.g. it went to another page, and nothing is drawn in vain.
  window.addEventListener('pointerdown', begin);
  window.addEventListener('pointerup', lift(() => endIn(CLICK_COMES_MS)));
  for (const ending of ['click', 'pointercancel']) {
    window.addEventListener(ending, lift(end));
  }
  window.addEventListener('blur', end);
  return () => (pressed?.isConnected || isAnyDown() ? tap : Promise.resolve());
}

// ════════════════════════════ END OF FILE ════════════════════════════
