// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/address.js — follows the address (#customers) when it changes from outside: the phone's back button, a pressed notification.
//
//  Owner's rule kept here: a window closes only by its own button. While one is open the page under it stays, whatever the phone does:
//    the back button (or forward)  → the address is given back and the window shakes, as at a tap outside it;
//    a pressed notification        → its page opens when the last window is closed.
//  ! The program knows where he stands by a NUMBER of its own in every entry of the history (history.state), and asks no browser for it:
//    every entry that the program stands on gets the next number of a range, and the range is this document's and its reloads'.
//    Under a window he must stand on the page's entry. At every landing off it the program takes ONE step toward it, never the whole
//    distance and never a wait for an earlier step: a browser may drop a step asked while another is under way, and may take each in
//    its turn (both measured), and one step at every landing comes home on both.
//  ! Only what is left of "it can't be told": an entry without a number of this range whose making did not change the length of the
//    history (it replaced exactly one entry ahead, or the history is full, or the version before made it). There the step is taken like
//    a notification's: the entry takes the page's address, and its own address opens when the last window is closed. Nothing he typed
//    is lost on any of them.
//  ! A step back from the entry that the program was opened on (after «تحديث», after signing in, from a pressed notification) leaves the
//    program, and no page can refuse that. So when a window opens there, an entry of the program's own goes on top of it, with the
//    same address: the back button takes that one, and the program steps onto it again.
//  ! The program's own entry does not outlive its window. When the LAST window is closed (his press on its button), the program steps
//    off its own entry at once, back onto the entry it was opened on: so from the installed icon one back press leaves, as ever. The
//    entry that is left ahead keeps its number and says that it was left: a step onto it (his forward button) is stepped back at once.
//    A timer only ends a wait, or asks ONCE more for a step that no landing followed within a second (STEP_LANDS_WITHIN_MS): where a
//    phone drops the step off its own entry without a word, he goes on standing on that entry, and his first back press only moves
//    him onto the page's entry under it, which shows the same page.
//    While the step off is under way (a few milliseconds) there is ONE landing that everybody waits for:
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
//    And a second back press that the phone takes before the program has answered the first (a few milliseconds) goes one entry
//    further: from the first entry it leaves the program, and what he typed in the window is lost; onto an entry without a number of
//    this range it is taken like a pressed notification: the window stays with what he typed, and that entry's page opens when he
//    closes it.
//  The program's own move to another page (pages.goTo) changes the address through moveAddressTo(), so that its entry has its number
//  before anybody is told; the page itself is shown by ui/pages.js. A link of the program's own (a tab of the bar, <a href="#stock">)
//  is such a move too, never the browser's: followed by the browser its entry would come from outside, and where its making does not
//  change the length of the history (it takes the place of the entry that the program left ahead after a window; the history is
//  full) a range of its own began there, so that a step onto the entries before it was taken for a pressed notification.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT AN ENTRY SAYS
//    2. WHERE HE STANDS
//    3. THE PROGRAM'S OWN MOVES
//    4. THE STEP OFF THE PROGRAM'S OWN ENTRY
//    5. FOLLOWING THE ADDRESS
// ══════════════════════════════════════════════════════════════════════
import { isWindowOpen, shakeTopWindow, whenWindowOpens, whenWindowsClose } from './windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT AN ENTRY SAYS
// ──────────────────────────────────────────────────────────────────────
// The keys of history.state. An entry keeps them through a reload, «تحديث» and a step away and back.
const AT    = 'quartzAt';      // the running number of the entry inside its range
const RANGE = 'quartzRange';   // the range that the number counts in: what one document of the program and its reloads numbered
const FIRST = 'quartzFirst';   // an entry that a document of the program was opened on: a step back from it leaves the program
const OWN   = 'quartzOwn';     // the program's own entry on top of that one: it comes with a window
const LEFT  = 'quartzLeft';    // the program's own entry after its window: a step onto it is stepped back at once

const newRange = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// Is he on the program's own entry? pages.goTo then puts its page in the place of that entry instead of adding one.
export const isOnOwnEntry = () => history.state?.[OWN] === true;

// Is he on an entry that the program was opened on? Now, or before «تحديث» or a reload: the entry itself says it, whichever document wrote it.
const isOnFirstEntry = () => history.state?.[FIRST] === true;

// → the state that an entry keeps when its address is replaced (pages.goInstead, new-version.js): its number, its range, and
// "the program was opened here"; null when it has none of them
export function keptState() {
  const state = history.state ?? {};
  const kept = {};
  for (const key of [AT, RANGE, FIRST]) {
    if (state[key] !== undefined) {
      kept[key] = state[key];
    }
  }
  return Object.keys(kept).length === 0 ? null : kept;
}

// ──────────────────────────────────────────────────────────────────────
//  2. WHERE HE STANDS
// ──────────────────────────────────────────────────────────────────────
const STEP_LANDS_WITHIN_MS = 1000;   // a step between two entries of one document lands within a few milliseconds; after this long it never will
let range = null;                    // the range that this document numbers in
let standAt = 0;                     // the number of the entry he stands on: read at the last landing, or set by the program's own move
let pageAt = 0;                      // the number of the entry he must stand on: the page's, or the program's own on top of it
let lengthBefore = 0;                // history.length at the last landing: when it changed, the entry he came onto is new for sure
let isMoving = false;                // the program's own move is under way: its `popstate` fires inside the assignment of the address
let landing = null;                  // while the program's own step off its entry is under way: the promise of its landing; else null
let isReplacing = false;             // the step was asked for by whoever replaces the page: no entry of the program's own goes on top again
let afterOwnStep = () => {};         // followAddress() says what it does when that step has landed

// → what a plain entry of this document says: its number in this document's range
const numbered = (at) => ({ [AT]: at, [RANGE]: range });

// Does the entry he stands on carry a number of this document's range?
const isNumberedHere = () => history.state?.[RANGE] === range && Number.isInteger(history.state?.[AT]);

// → the promise of the landing while the program steps off its own entry, else null. pages.goTo waits for it.
export const ownStepLanding = () => landing;

// ──────────────────────────────────────────────────────────────────────
//  3. THE PROGRAM'S OWN MOVES
// ──────────────────────────────────────────────────────────────────────
// The program goes on to another address (pages.goTo): a new entry right behind the one he stands on, with the next number.
// ! `location.hash = …` fires `popstate` INSIDE the assignment (measured in both engines), before the entry can have its number: the mark
//   around that line tells the one listener that this landing is the program's own.
export function moveAddressTo(address) {
  if (location.hash === `#${address}`) {
    return;   // the address bar says it already: the browser makes no entry
  }
  isMoving = true;
  location.hash = address;
  isMoving = false;
  standAt += 1;
  pageAt = standAt;
  history.replaceState(numbered(standAt), '');
  lengthBefore = history.length;
}

// The page of another address takes the place of the program's own entry (pages.goTo under a window there). The entry keeps its
// number and is a plain one from now on: no step is owed when its window closes.
export function takeOwnEntry(address) {
  history.replaceState(numbered(standAt), '', `#${address}`);
}

// ──────────────────────────────────────────────────────────────────────
//  4. THE STEP OFF THE PROGRAM'S OWN ENTRY
// ──────────────────────────────────────────────────────────────────────
// The program's one step off its own entry, back onto the entry it was opened on. → a promise, kept when it has landed:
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
    // The entry that is left ahead keeps its number and says that it was left: his forward button onto it is stepped back at once.
    history.replaceState({ [AT]: history.state[AT], [RANGE]: history.state[RANGE], [LEFT]: true }, '');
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

// ──────────────────────────────────────────────────────────────────────
//  5. FOLLOWING THE ADDRESS
// ──────────────────────────────────────────────────────────────────────
// pages: of ui/pages.js. shownAddress(): the address of the page that stands on the screen. openAddress(): the one in the address bar.
export function followAddress({ pages, shownAddress, openAddress }) {
  let wanted = null;        // the address that waits for the last window to close
  let wantedOver = null;    // the page that stood under the window when it began to wait
  let askingAgain = null;   // the timer of the one look-again after a step toward the page's entry

  // The entry he stands on begins a range of its own: nothing is known of what lies around it. address: the one it takes, if another.
  function beginRange(address) {
    range = newRange();
    standAt = 0;
    pageAt = 0;
    history.replaceState({ ...numbered(0), [FIRST]: true }, '', address);
  }

  // A window is open on an entry that the program was opened on: the program's own entry goes on top, and takes the back button's step.
  // ! Only where he stands on the PAGE's entry. A window that opens while the program's answer to his back press is under way finds
  //   him on the entry before the page's: an entry on top of that one would drop the page's own, and the address would say another page.
  function coverFirstEntry() {
    if (!isOnFirstEntry() || standAt !== pageAt) {
      return;   // a step back from here stays in the program, he stands on the program's own entry already, or off the page's entry
    }
    standAt += 1;
    pageAt = standAt;
    history.pushState({ ...numbered(standAt), [OWN]: true }, '');   // the same address: no page changes and nothing is told
    lengthBefore = history.length;
  }

  // The address under an open window waits for the last window to close.
  function keepWaiting(address) {
    if (address !== shownAddress()) {
      wanted = address;
      wantedOver = shownAddress();
    }
  }

  // Under a window he stands off the page's entry: ONE step toward it (the header says why not more, and why no wait).
  // mayAskAgain: when no landing at all follows within STEP_LANDS_WITHIN_MS the phone dropped the step without a word, and it is asked
  // for once more, ONCE.
  function stepToPage(mayAskAgain = true) {
    history.go(Math.sign(pageAt - standAt));
    clearTimeout(askingAgain);
    askingAgain = mayAskAgain ? setTimeout(lookAgain, STEP_LANDS_WITHIN_MS) : null;
  }

  // No landing came after the step toward the page's entry: the same step again, when it is still owed.
  function lookAgain() {
    askingAgain = null;
    if (isWindowOpen() && landing === null && standAt !== pageAt) {
      stepToPage(false);
    }
  }

  // He landed on an entry of this document's range. before: the number he stood on until now.
  function onNumberedEntry(before) {
    if (!isWindowOpen()) {
      if (history.state[LEFT] === true) {
        history.go(-1);   // the program's own entry after its window: nobody stands on it
      } else if (isOnOwnEntry()) {
        stepOffOwnEntry();   // the program closed the window while its answer to his back press was under way
      } else {
        pageAt = standAt;
        if (openAddress() !== shownAddress()) {
          pages.follow();
        }
      }
      return;
    }
    if (standAt === pageAt) {
      if (openAddress() !== shownAddress()) {   // an entry from outside took the page's place before: it has the page's address again
        keepWaiting(openAddress());
        history.replaceState(history.state, '', `#${shownAddress()}`);
      }
      return;
    }
    if (Math.abs(pageAt - standAt) > Math.abs(pageAt - before)) {
      shakeTopWindow();   // his press took him farther from the page's entry; the program's own steps bring him nearer
    }
    stepToPage();
  }

  // He landed on an entry without a number of this range: one from outside (a pressed notification, a typed address), one of another
  // document of the program, or one of the version before. isNew: the history's length changed, so it was made just now.
  function onOtherEntry(isNew, before) {
    if (!isWindowOpen()) {
      if (isNew) {
        standAt = before + 1;
        pageAt = standAt;
        history.replaceState(numbered(standAt), '');
      } else {
        beginRange();
      }
      if (openAddress() !== shownAddress()) {
        pages.follow();
      }
      return;
    }
    shakeTopWindow();
    keepWaiting(openAddress());
    if (!isNew) {
      beginRange(`#${shownAddress()}`);   // it can't be told where the page's own entry is: this one takes its place
      coverFirstEntry();                  // one more step back might leave the program
      return;
    }
    standAt = before + 1;
    if (standAt === pageAt) {   // it was made while he stood off the page's entry, and took its place (measured): it takes its address too
      history.replaceState(numbered(standAt), '', `#${shownAddress()}`);
      return;
    }
    history.replaceState(numbered(standAt), '');
    stepToPage();
  }

  // He came onto an entry: by a step, or because one was made from outside. Where he stands is read here, at `popstate`: both engines
  // fire it at every kind of landing, and with two close steps both `hashchange` come after both `popstate` and would read the last state.
  function onLanding() {
    if (isMoving || landing !== null) {
      return;   // the program's own move numbers its entry itself; its own step off its entry is answered by afterOwnStep
    }
    clearTimeout(askingAgain);
    askingAgain = null;
    const isNew = history.length !== lengthBefore;
    lengthBefore = history.length;
    const before = standAt;
    if (isNumberedHere()) {
      standAt = history.state[AT];
      onNumberedEntry(before);
    } else {
      onOtherEntry(isNew, before);
    }
  }

  // The program's own step off its entry has landed: he stands on the entry that the program was opened on.
  afterOwnStep = () => {
    if (isNumberedHere()) {
      standAt = history.state[AT];
      pageAt = standAt;
    } else {
      beginRange();   // the step was called off, or the entry under the program's own one is of the version before
    }
    lengthBefore = history.length;
    if (!isReplacing && isWindowOpen()) {
      coverFirstEntry();   // a window came while the step was under way
    }
  };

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

  // The document's own entry at its start: on the program's own entry (a reload under a window) it steps off; on an entry that has a
  // number (a reload, «تحديث», the forward button into the program) it goes on counting from it; any other begins a range.
  function startOnEntry() {
    if (isOnOwnEntry()) {
      range = history.state[RANGE] ?? newRange();
      stepOffOwnEntry();
    } else if (Number.isInteger(history.state?.[AT]) && history.state[RANGE] !== undefined) {
      range = history.state[RANGE];
      standAt = history.state[AT];
      pageAt = standAt;
      history.replaceState({ ...numbered(standAt), [FIRST]: true }, '');   // a step back from here leaves this document
    } else {
      beginRange();
    }
    lengthBefore = history.length;
  }

  // He pressed a link of the program's own (the header says why the browser must not follow it).
  // ! Under a window, where a browser does not hold what lies under it, a link is no way around the window's button: the window
  //   shakes, and the link's page waits like a pressed notification's.
  function onLinkPressed(event) {
    const link = event.target.closest('a[href^="#"]');
    const isPlainPress = event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    if (link === null || !isPlainPress || event.defaultPrevented) {
      return;   // no link of the program's, or a press that asks the browser for another tab or window: the browser's own
    }
    event.preventDefault();
    const address = link.getAttribute('href').slice(1);
    if (isWindowOpen()) {
      shakeTopWindow();
      keepWaiting(address);
    } else if (address !== shownAddress()) {
      pages.goTo(address);
    }
  }

  window.addEventListener('popstate', onLanding);
  document.addEventListener('click', onLinkPressed);
  whenWindowOpens(coverFirstEntry);
  // ! The step is asked for in the very turn of his press on the window's button, never by a timer (the header says why).
  whenWindowsClose(() => stepOffOwnEntry().then(() => setTimeout(afterWindows, 0)));
  startOnEntry();
}

// ════════════════════════════ END OF FILE ════════════════════════════
