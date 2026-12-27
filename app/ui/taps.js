// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/taps.js — passes taps, typing and forms on to the page that is open (ui/pages.js)
//
//  In a page: [data-go] opens another page, [data-act] presses an action of this one, [data-input] tells it what he types in a box,
//  and a form with [data-submit] is sent to it.
//  ! He decides on what he sees. While nobody knows whether what stands there is true, a tap waits, and then goes on with the same button of
//  the page that was drawn anew (ui/pressed.js).
//  ! The browser ticks a box by itself with every tap on it, also with one that does nothing here: that tick is taken back (press).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT WAITED
//    2. LISTENING
// ══════════════════════════════════════════════════════════════════════
import { tellFailure } from '../data/connection.js';
import { togglePin } from './parts.js';
import { explain, isWindowOpen, runOnce, showFormError, submitForm, untilWindowOpens } from './windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT WAITED
// ──────────────────────────────────────────────────────────────────────
const LONGEST_TURN_MS = 5000;   // then the next one begins, though the one before it is still at work

// → a function that does works one after the other, in their order. ! A window that one of them opens covers the page, so whatever he pressed
// after it falls on nothing, as if none of them had waited.
function oneByOne() {
  let before = Promise.resolve();
  return (work) => {
    const mine = before.then(() => (isWindowOpen() ? undefined : work()));
    const isLong = new Promise((resolve) => { setTimeout(resolve, LONGEST_TURN_MS); });
    before = Promise.race([mine.catch(() => {}), untilWindowOpens(), isLong]);
    return mine;
  };
}

// What could not be done (no internet, no permission) is explained in a window.
async function runSafely(work) {
  try {
    await work();
  } catch (error) {
    tellFailure(error, (text) => explain({ title: 'لم يتم الإجراء', text }));
  }
}

// → { press(button), send(form) }. isSure(element): may it work at once? untilSure(element): waits until the page is known to be true. → a function
// that finds what to act on then: the element, or the same one of the page that was drawn anew, or null: nothing.
function makeHands(pages, { isSure, untilSure }) {
  const inTurn = oneByOne();
  const act = (button) => pages.current.actions[button.dataset.act](button);
  // For a tap that waited. isTicked: what it asked of a box, undefined of a button. The box that stands there by now says that too.
  const actWith = (isTicked) => (button) => {
    if (isTicked !== undefined) {
      button.checked = isTicked;
    }
    return act(button);
  };
  const submit = (form) => pages.current.actions[form.dataset.submit](form);

  // work: act or submit. mark: runOnce or submitForm, for the button or form of the page that was drawn anew: it works now, not the old one.
  async function workWhenSure(element, finding, work, mark) {
    const find = await finding;
    await inTurn(async () => {
      const found = find();
      if (found === element) {
        await work(element);
      } else if (found !== null) {
        await mark(found, () => work(found));
      }
    });
  }

  return {
    // ! At once when nothing is in doubt: a phone opens its photos only in the same moment as the tap. → did it begin at once? Not a second
    //   tap while the first one is at work: it does nothing.
    press: (button) => {
      const isAtOnce = !button.hasAttribute('aria-busy') && isSure(button);
      const { checked } = button;
      runOnce(button, () => runSafely(
        () => (isAtOnce ? act(button) : workWhenSure(button, untilSure(button), actWith(checked), runOnce))));
      return isAtOnce;
    },
    send: (form) => {
      const finding = isSure(form) ? null : untilSure(form);   // ! it looks at the form before that is marked as working
      submitForm(form, () => (finding === null ? submit(form) : workWhenSure(form, finding, submit, submitForm)));
    },
  };
}

// ──────────────────────────────────────────────────────────────────────
//  2. LISTENING
// ──────────────────────────────────────────────────────────────────────
// view: the element of the page. sureness: { isSure, untilSure } for makeHands()
export function listenToTaps(view, pages, sureness) {
  const { press, send } = makeHands(pages, sureness);

  view.addEventListener('click', (event) => {
    const element = event.target.closest('[data-go], [data-act]');
    if (element === null) {
      return;
    }
    if (element.dataset.go !== undefined) {
      pages.goTo(element.dataset.go);
    } else if (element.dataset.act === 'toggle-pin') {
      togglePin(element);
    } else if (element.dataset.act === 'try-again') {
      pages.refresh();
    } else {
      const isAtOnce = press(element);
      if (!isAtOnce) {
        event.preventDefault();   // ! else a box would show what nobody has asked the server for
      }
    }
  });
  // a tile or a card is not a real button: the keyboard presses it here
  view.addEventListener('keydown', (event) => {
    if ([' ', 'Enter'].includes(event.key) && event.target.matches('div[role=button]')) {
      event.preventDefault();
      event.target.click();
    }
  });
  view.addEventListener('input', (event) => {
    // what was wrong is being corrected
    if (event.target.form) {
      showFormError(event.target.form, '');
    }
    if (event.target.dataset.input !== undefined) {
      runSafely(() => pages.current.actions[event.target.dataset.input](event.target));
    }
  });
  view.addEventListener('submit', (event) => {
    event.preventDefault();
    send(event.target);
  });
}

// ════════════════════════════ END OF FILE ════════════════════════════
