// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/finger.js — is his finger, or the button of his mouse, down right now?
//
//  ! A tap begins and ends on the same button. A page that is drawn anew between the two takes the button away from under his finger, and his tap
//    does nothing at all. So whatever is drawn by itself, because the server answered, waits here first (ui/pages.js).
//  ! It waits as long as he holds it: a mouse presses a button after two seconds as well as after a tenth of one, and a card that he drags has to
//    find its place. What ends the wait is what the browser tells: the click, the lift, that his finger moves the page (pointercancel), or that he
//    went to another program (blur). Time alone ends it only where nothing was told.
// ══════════════════════════════════════════════════════════════════════
const CLICK_COMES_MS  = 1000;        // on a busy phone the click comes some moments after the lift. After this long none will: he marked words
const LONGEST_HOLD_MS = 10 * 1000;   // the word that he let go was lost

// → untilTapEnds(): a promise that ends when his tap has done its work, or at once when nothing is down, or what he pressed is gone already
export function watchFinger() {
  let pressed = null;                // what his finger came down on
  let tap     = Promise.resolve();   // ends with his tap
  let endTap  = null;                // ends it; null while nothing is down
  let timer   = null;

  function end() {
    clearTimeout(timer);
    endTap?.();
    endTap = null;
  }

  function endIn(ms) {
    clearTimeout(timer);
    timer = setTimeout(end, ms);
  }

  // A second finger, or a second tap before the click of the first one: whoever waits for the first waits for this one too.
  function begin({ target }) {
    pressed = target;
    if (endTap === null) {
      tap = new Promise((resolve) => { endTap = resolve; });
    }
    endIn(LONGEST_HOLD_MS);
  }

  // ! The window hears them after everybody else, so a tap has done its work by then, e.g. it went to another page, and nothing is drawn in vain.
  window.addEventListener('pointerdown', begin);
  window.addEventListener('pointerup', () => endIn(CLICK_COMES_MS));
  for (const ending of ['click', 'pointercancel', 'blur']) {
    window.addEventListener(ending, end);
  }
  return () => (pressed?.isConnected ? tap : Promise.resolve());
}

// ════════════════════════════ END OF FILE ════════════════════════════
