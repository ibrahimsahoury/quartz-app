// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/page-moves.js — the program's own moves to another address: one more entry behind the one he stands on (goTo), or in
//  its place (goInstead). The entries and their numbers: ui/address.js. The page itself is shown by ui/pages.js.
// ══════════════════════════════════════════════════════════════════════
import { isOnOwnEntry, keptState, leaveOwnEntry, moveAddressTo, ownStepLanding, takeOwnEntry } from './address.js';

// show(address): shows the page of an address (ui/pages.js), → a promise: the page is shown ·
// shownAddress(): the address of the page that stands on the screen. → { goTo, goInstead }
export function createMoves({ show, shownAddress }) {
  // The program's own move to another page.
  // ! It shows the page itself, and doesn't wait for the address to tell: a move of the program is never taken for one from outside.
  function goTo(address) {
    const landing = ownStepLanding();
    if (landing !== null) {   // the last window was just closed and the program steps off its own entry (ui/address.js):
      landing.then(() => goTo(address));   // the page goes where that step lands, a few milliseconds later
      return;
    }
    if (shownAddress() !== address && isOnOwnEntry()) {
      takeOwnEntry(address);   // under a window on the program's own entry: the page takes that entry's place, and keeps its number
    } else if (shownAddress() !== address) {
      moveAddressTo(address);   // a new entry with the next number (ui/address.js)
    }
    show(address);
  }

  // The page of this address takes the place of the entry he stands on. → a promise: the page is shown
  function showInstead(address) {
    history.replaceState(keptState(), '', `#${address}`);
    return show(address);
  }

  // Goes on to another address in place of this one, so the phone's back button doesn't come here again. → a promise: the page is shown
  // ! Where nothing has to be waited for, the page takes its place in the caller's own turn, as ever: whoever goes on in his next line
  //   (the bell over his first page, main.js) finds that page there. Only on the program's own entry, or while the program steps off it,
  //   that step comes first (ui/address.js): otherwise the entry under it would keep this page's address.
  function goInstead(address) {
    if (ownStepLanding() === null && !isOnOwnEntry()) {
      return showInstead(address);
    }
    return leaveOwnEntry().then(() => showInstead(address));
  }

  return { goTo, goInstead };
}

// ════════════════════════════ END OF FILE ════════════════════════════
