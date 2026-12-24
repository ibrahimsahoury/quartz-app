// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/address.js — follows the address (#customers) when it changes from outside: a tab, the phone's back button, a pressed notification.
//
//  Owner's rule kept here: a window closes only by its own button. While one is open the page under it stays, whatever the phone does:
//    the back button (or forward)  → the address is given back and the window shakes, as at a tap outside it;
//    a pressed notification        → its page opens when the last window is closed.
//  ! A browser that can't tell where it stands in its history can't tell the two apart: there the back button's step is taken like a
//    notification's, when the last window is closed. Nothing he typed is lost on any of them. Such a browser is an iPhone before
//    iOS 26.2, and one that has lost its place: in the iPhone's engine (measured in WebKit 2.52) the program's own entry never comes
//    into the browser's list, and after a step onto it that list names no entry for the rest of the document.
//  ! A step back from the entry that the program was opened on (after «تحديث», after signing in, from a pressed notification) leaves the
//    program, and no page can refuse that. So when a window opens there, an entry of the program's own goes on top of it, with the
//    same address: the back button takes that one, and the program steps onto it again.
//  ! The program's own entry never outlives its window, and no step is taken by a timer. When the LAST window is closed (his press on its
//    button), the program steps off its own entry at once, back onto the entry it was opened on: so from the installed icon one back
//    press leaves, as ever. While that step is under way (a few milliseconds) there is ONE landing that everybody waits for:
//      a second "no window is left" in a row     → the same step, never a second one (two steps left the page he saved on);
//      pages.goTo right after a close            → the page is shown where the step lands (ui/pages.js);
//      a window that opens meanwhile             → the program's own entry goes on top again at the landing.
//    And a step that lands on the program's own entry when no window stands any more (the program closed it while its answer to
//    his back press was under way) steps off it in the same way.
//  ! Whoever puts something in the PLACE of the page he stands on (another document after a stop, after «تحديث», after signing in;
//    another page: pages.goInstead) awaits leaveOwnEntry() first: it is that same landing, or a step of its own when a window still
//    stands. Only then it replaces: a step that is under way would call a leaving off, and what comes takes the place of the entry that
//    the program was opened on, so the back button neither loads the left page once more nor comes back to a form that was saved.
//    A document that starts on the program's own entry (a reload under a window) steps off it the same way.
//  ! Two limits that no page can lift (docs/decisions.md). Chrome on Android lets its back button skip the entry that a page stood on when
//    it added one without his touching THAT page: the program's own entry holds the back button only where he touched the page since he
//    came to it. Where he touched nothing, nothing typed can be lost.
//    And a second back press that the phone takes before the program has answered the first leaves the program from that first entry.
//  The program's own moves (pages.goTo, pages.goInstead) show their page themselves and are no business of this file.
// ══════════════════════════════════════════════════════════════════════
import { isWindowOpen, shakeTopWindow, whenWindowOpens, whenWindowsClose } from './windows.js';

const FIRST = 'quartzFirst';   // history.state of an entry that a document of the program was opened on: a step back from it leaves the program
const OWN   = 'quartzOwn';     // history.state of the program's own entry on top of that one: it comes with a window, and stays until his next move

// Is he on the program's own entry? pages.goTo then puts its page in the place of that entry instead of adding one.
export const isOnOwnEntry = () => history.state?.[OWN] === true;

// Is he on an entry that the program was opened on? Now, or before «تحديث» or a reload: the entry itself says it, whichever document wrote it.
const isOnFirstEntry = () => history.state?.[FIRST] === true;

// → the state that an entry keeps when its address is replaced (pages.goInstead, new-version.js): only "the program was opened here"
export function keptState() {
  return isOnFirstEntry() ? { [FIRST]: true } : null;
}

const STEP_LANDS_WITHIN_MS = 1000;   // a step between two entries of one document lands within a few milliseconds; after this long it never will
let landing = null;                  // while the program's own step off its entry is under way: the promise of its landing; else null
let isReplacing = false;             // the step was asked for by whoever replaces the page: no entry of the program's own goes on top again
let afterOwnStep = () => {};         // followAddress() says what it does when that step has landed

// → the promise of the landing while the program steps off its own entry, else null. pages.goTo waits for it.
export const ownStepLanding = () => landing;

// The program's one step in the history: off its own entry, back onto the entry it was opened on. → a promise, kept when it has landed:
// at once when he does not stand on the program's own entry; the SAME promise for everybody while the step is under way.
// ! The wait has an end: a step that the browser calls off (he pressed something in the same moment) must not hold anybody for ever.
function stepOffOwnEntry() {
  if (landing !== null) {
    return landing;
  }
  if (!isOnOwnEntry()) {
    return Promise.resolve();
  }
  let hasLanded = false;
  const whenLanded = new Promise((resolve) => {
    const finish = () => {
      clearTimeout(waiting);
      window.removeEventListener('popstate', finish);
      hasLanded = true;
      landing = null;
      resolve();        // ! first: whatever fails after this must not hold those who wait for the landing (a page after a save, signing out)
      afterOwnStep();   // it runs before any of them goes on: they go on when this turn has ended
    };
    const waiting = setTimeout(finish, STEP_LANDS_WITHIN_MS);
    window.addEventListener('popstate', finish);
    // The entry that is left ahead becomes a plain one: a document that is loaded on it later (his forward button) starts as on any entry.
    history.replaceState(null, '');
    history.back();
  });
  landing = hasLanded ? null : whenLanded;
  return whenLanded;
}

// For whoever puts another document or another page in the place of the page he stands on, BEFORE that (the header says why).
// → a promise, kept when he stands off the program's own entry.
export function leaveOwnEntry() {
  isReplacing = true;
  return stepOffOwnEntry().then(() => { isReplacing = false; });
}

// pages: of ui/pages.js. shownAddress(): the address of the page that stands on the screen. openAddress(): the one in the address bar.
export function followAddress({ pages, shownAddress, openAddress }) {
  const browserHistory = window.navigation;   // undefined: this browser can't tell where it stands
  // → the key of the entry he stands on, or undefined: this browser can't tell, or it can't tell any more (the header says which)
  const keyNow = () => browserHistory?.currentEntry?.key;
  // The entries that were there before a move: one that is not among them was made by it (a pressed notification, a typed address).
  const known = new Set(browserHistory?.entries().map((entry) => entry.key));
  let hereKey = keyNow();                           // the entry that the shown page stands on; undefined: the browser could not tell
  let wanted = null;                                // the address that waits for the last window to close
  let wantedOver = null;                            // the page that stood under the window when it began to wait

  function standHere() {
    hereKey = keyNow();
    known.add(hereKey);
  }

  // A window is open on an entry that the program was opened on: the program's own entry goes on top, and takes the back button's step.
  function coverFirstEntry() {
    if (!isOnFirstEntry()) {
      return;   // a step back from here stays in the program, or he stands on the program's own entry already
    }
    history.pushState({ [OWN]: true }, '');   // the same address: no page changes and nothing is told
    standHere();
  }

  // The address changed under an open window: the page stays, and the address is the page's own again.
  function keepPage() {
    shakeTopWindow();
    const key = keyNow();
    const canTell = key !== undefined && hereKey !== undefined;   // the browser names the entry he came onto, and named the page's own
    if (canTell && known.has(key)) {   // the back button, or forward: refused
      const { committed, finished } = browserHistory.traverseTo(hereKey);
      committed.catch(() => {});   // the entry is gone, or a newer step called this one off: he stays where he is, and no page changes
      finished.catch(() => {});
      return;
    }
    wanted = openAddress();
    wantedOver = shownAddress();
    if (!canTell) {
      history.replaceState(history.state, '', `#${shownAddress()}`);   // it can't be told where the page's own entry is: this one takes its address
      coverFirstEntry();   // he stepped back onto the entry the program was opened on: one more step would leave it
    } else {
      known.add(key);
      history.back();   // a new entry stands right behind the one it was made from
    }
  }

  function onChange() {
    if (openAddress() === shownAddress()) {   // the program's own move, or the address was given back
      standHere();
    } else if (isWindowOpen()) {
      keepPage();
    } else {
      standHere();
      pages.follow();
    }
  }

  // The program's own step off its entry has landed: he stands on the entry that the program was opened on.
  afterOwnStep = () => {
    standHere();
    if (!isReplacing && isWindowOpen()) {
      coverFirstEntry();   // a window came while the step was under way
    }
  };

  // He stepped between two entries of one address: the back button under a window on the entry the program was opened on, the step onto
  // the program's own entry (the program's answer to that, or his forward button), or the program's own step off it.
  function onStep() {
    if (landing !== null) {
      return;   // the program's own step off its entry: afterOwnStep answers it
    }
    if (openAddress() !== shownAddress()) {
      return;   // another page's address: `hashchange` follows and says what to do
    }
    // Where he stands decides, not what the program remembers: under a window the entry right ahead of a first one is the program's own,
    // also when he came onto it by the forward button before the window opened.
    if (isWindowOpen() && isOnFirstEntry()) {
      history.forward();   // ! never a new entry: the browser's back button skips an entry that a page left by adding one without his tap
      shakeTopWindow();
      return;
    }
    // He landed on the program's own entry and no window stands: the program closed it (a save's answer) while that step forward was
    // under way. The entry never outlives its window, so the program steps off it here, as it does at his press on a window's button.
    if (!isWindowOpen() && isOnOwnEntry()) {
      stepOffOwnEntry();
      return;
    }
    standHere();
  }

  // → the address that waited under the window, or null: nothing waited, or he himself went on to another page from inside the window
  // (his newest press wins; the notification stays in the bell's list)
  function takeWanted() {
    const address = wanted;
    wanted = null;
    return shownAddress() === wantedOver ? address : null;
  }

  // The last window is closed and the program stands off its own entry: the page that waited under the window opens. After a tick: a
  // screen that closes its windows and goes on to its own page moves first. Told twice in a row, the second time finds nothing that waits.
  function afterWindows() {
    if (isWindowOpen()) {
      return;   // another window came meanwhile
    }
    const address = takeWanted();
    if (address !== null) {
      pages.goTo(address);
    }
  }

  window.addEventListener('hashchange', onChange);
  window.addEventListener('popstate', onStep);
  whenWindowOpens(coverFirstEntry);
  // ! The step is asked for in the very turn of his press on the window's button, never by a timer (the header says why).
  whenWindowsClose(() => stepOffOwnEntry().then(() => setTimeout(afterWindows, 0)));
  if (isOnOwnEntry()) {
    stepOffOwnEntry();   // a reload under a window: no window is left, so the program's own entry goes
  } else {
    history.replaceState({ [FIRST]: true }, '');   // a step back from here leaves the program
  }
}

// ════════════════════════════ END OF FILE ════════════════════════════
