// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/pages.js — opens pages by their address (#customers), and passes taps to the page that is open.
//
//  A page is an object:
//    load(recordId) reads what it needs from the database and keeps it (optional); #edit-order/5 gives it '5'
//    render()       → html`…`
//    onShown(view)  after it is on the screen (optional)
//    onOpen()       he comes from another page: called before load() (optional)
//    hasPeriods     true when «اليوم», «شهر»… are chosen on it: it is read again when he comes back to the program on another day (optional)
//    actions        {name: (element) => …} for data-act buttons, data-input boxes and data-submit forms
//
//  A page that was read before is drawn at once from the memory (data/memory.js), and again when the server answers something else.
//  ! Until it is known that all of it is true at one moment, a tap on it waits. Only the tabs, chips and tiles that are pressed or not
//  (aria-pressed) don't: they change what the page shows, and nothing else.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. TAPS, TYPING, FORMS
//    2. PUTTING IT TOGETHER
// ══════════════════════════════════════════════════════════════════════
import { ActionError, CHANGING_TEXT, tellFailure } from '../data/connection.js';
import { rememberHeights } from './card-heights.js';
import { html } from './html.js';
import { failureBox, loadingBox, togglePin } from './parts.js';
import { rememberPressed } from './pressed.js';
import { clockText, todayText } from './text.js';
import { closeAllWindows, explain, runOnce, showFormError, submitForm } from './windows.js';

// ──────────────────────────────────────────────────────────────────────
//  1. TAPS, TYPING, FORMS
// ──────────────────────────────────────────────────────────────────────
// What could not be done (no internet, no permission) is explained in a window.
async function runSafely(work) {
  try {
    await work();
  } catch (error) {
    tellFailure(error, (text) => explain({ title: 'لم يتم الإجراء', text }));
  }
}

// isSure(element): may the tap on it work at once? untilSure(element): → what to act on when the page is known to be true: the element,
// or the same button of the page that was drawn anew, or null: nothing.
function listenTo(view, pages, { isSure, untilSure }) {
  const act = (button) => pages.current.actions[button.dataset.act](button);

  async function actWhenSure(button) {
    const pressed = await untilSure(button);
    if (pressed === button) {
      await act(button);
    } else if (pressed !== null) {
      await runOnce(pressed, () => act(pressed));
    }
  }

  // ! At once when nothing is in doubt: a phone opens its photos only in the same moment as the tap.
  const press = (button) => runOnce(button, () => runSafely(() => (isSure(button) ? act(button) : actWhenSure(button))));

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
      press(element);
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
    const form = event.target;
    submitForm(form, async () => {
      if (isSure(form) || await untilSure(form) === form) {
        await pages.current.actions[form.dataset.submit](form);
      }
    });
  });
}

// ──────────────────────────────────────────────────────────────────────
//  2. PUTTING IT TOGETHER
// ──────────────────────────────────────────────────────────────────────
const LOOK_AGAIN_MS = 300;
const MOST_ROUNDS   = 5;

// For a page that reads by itself, e.g. the login page. The answer is that of read() in data/memory.js.
async function readPlainly(load) {
  await load();
  const readAt = Date.now();
  return { failure: undefined, isTogether: true, isOther: async () => false, readAt: () => readAt, readAgain: () => readPlainly(load) };
}

// Over a page that could not be compared with the server. e.g. «لا يوجد اتصال بالإنترنت. … ما تراه وصل إلى هاتفك الساعة 3:20 م.»
const oldPageLine = ({ message, readAt }) => html`<p class="old-page" role="status">${message}
  ما تراه وصل إلى هاتفك الساعة <bdi dir="rtl">${clockText(readAt)}</bdi>.</p>`;

// findPage(name) → {name, page, connection, isForm, isTyped} for the part of the address before '/': it may answer with another page than the one
//   asked for (e.g. the login page). connection: of data/memory.js, when the page is read with it. isForm: work begins on it, so it is drawn
//   only when all of it is true. isTyped: what he types stands on the page itself, so it is not drawn anew under his hands.
// beforeShowing(): checked while the page loads; it throws when the page may not be shown any more. → true when what he may do is not as before
export function createPages({ view, findPage, beforeShowing, onShown }) {
  let shownName = '';
  let readOn = '';         // the day on which the page was read
  let waitingTaps = 0;
  let waitingPapers = 0;   // files that are made when the page was compared with the server
  // The page that stands here, another one with every page shown, so a slow answer never lands on a newer page: { isTyped,
  //   reading: what read() of data/memory.js answered last, failure: why that can't be drawn, or null,
  //   old: null, or while the server can't be asked { message, readAt: when it was read }
  //   doubts: how many works still have to tell whether what stands there is true, settled: the promise that they told it }
  let opened = null;

  // ── 2.1 Drawing ───────────────────────────────────────────────────────
  function draw() {
    const topLine = opened.old !== null && oldPageLine(opened.old);
    const heights = rememberHeights(view);
    view.innerHTML = html`<div class="wrap" data-route="${shownName}">${topLine}${pages.current.render()}</div>`.text;
    heights.giveBack();
    pages.current.onShown?.(view);
  }

  // Draws what was read. Answers of two moments may not fit together, e.g. an order whose customer is gone: then it keeps the failure.
  function drawReading(one) {
    one.failure = one.reading.failure ?? null;
    if (one.failure !== null) {
      return;
    }
    try {
      draw();
    } catch (error) {
      one.failure = error;
    }
  }

  // The same with the server's answers. When he may not open the page any more, another one stands at this address.
  function drawAnswered(one) {
    const [name] = openAddress().split('/');
    if (findPage(name).name === shownName) {
      drawReading(one);
    } else {
      pages.refresh();
    }
  }

  function showFailure(error, one) {
    tellFailure(error, (text) => {
      if (opened === one) {
        view.innerHTML = failureBox(text).text;
      }
    });
  }

  // He has a window open, or writes in a box of the page: drawing it anew now would disturb him, unless he waits for that himself.
  function isBusy() {
    if (waitingPapers > 0) {
      return false;
    }
    const hasWindow = document.body.classList.contains('locked');
    const focused = document.activeElement;
    const isWriting = view.contains(focused) && focused.matches('input, select, textarea');
    return hasWindow || (isWriting && waitingTaps === 0);
  }

  async function untilFree(one) {
    while (opened === one && isBusy()) {
      await new Promise((resolve) => { setTimeout(resolve, LOOK_AGAIN_MS); });
    }
  }

  // ── 2.2 Is it true? ───────────────────────────────────────────────────
  // A thin line over what stands there, while the server is asked (app.css).
  const showAsking = (isAsking) => view.classList.toggle('asking', isAsking);

  // While work() runs nobody knows whether what stands on the page is true.
  async function inDoubt(one, work) {
    one.doubts += 1;
    try {
      await work();
    } finally {
      one.doubts -= 1;
    }
  }

  // ! What stands on the page may be old, or be read anew right now: a tap on it waits until that is known. → what to act on then, or null:
  // the page was drawn anew meanwhile, and shows something else there, so he looks at it first (ui/pressed.js).
  async function untilSure(element) {
    const isOneRecord = openAddress().includes('/');
    const pressed = element.matches('form') ? null : rememberPressed(element, view, isOneRecord);
    waitingTaps += 1;
    try {
      while (opened.doubts > 0) {
        await opened.settled;
      }
    } finally {
      waitingTaps -= 1;
    }
    if (element.isConnected) {
      return element;
    }
    return pressed === null ? null : pressed.findAgain();   // what he typed in a form is gone with it
  }

  const isSure = (element) => opened.doubts === 0 || element.matches('[aria-pressed]');

  // For the tabs and boxes of the page. While it is being read half of it may be there: then it is drawn when all of it is.
  function redraw() {
    try {
      draw();
    } catch (error) {
      if (opened.doubts === 0) {
        throw error;
      }
    }
  }

  // Reads the page again and draws it, for as long as the server tells something else than what stands there.
  async function correct(one) {
    for (let rounds = 0; rounds < MOST_ROUNDS; rounds += 1) {
      if (isBusy()) {
        showAsking(false);   // the server answered: now it waits for him
        await untilFree(one);
      }
      if (opened !== one) {
        return;
      }
      showAsking(true);
      one.reading = await one.reading.readAgain();
      if (opened !== one) {
        return;
      }
      drawAnswered(one);
      if (!(await one.reading.isOther())) {
        return;
      }
    }
    throw new ActionError(CHANGING_TEXT);
  }

  // old: as in `opened`. The line over the page comes, or goes.
  async function tellOld(one, old) {
    const isLineThere = one.old !== null;
    one.old = old;
    if (old === null && !isLineThere) {
      return;
    }
    await untilFree(one);
    if (opened === one) {
      draw();
    }
  }

  // Compares what stands on the page with the server. allowing: beforeShowing()'s answer, or false
  async function compare(one, allowing) {
    showAsking(true);
    try {
      const isToRead = (await Promise.all([one.reading.isOther(), allowing])).includes(true);
      if (isToRead) {
        await inDoubt(one, () => correct(one));
      }
      if (one.failure !== null) {
        throw one.failure;
      }
      await tellOld(one, null);
    } catch (error) {
      if (one.failure === null && error.isOffline) {
        await tellOld(one, { message: error.message, readAt: one.reading.readAt() });
      } else {
        one.failure = error;
        showFailure(error, one);
      }
    } finally {
      if (opened === one) {
        showAsking(false);
      }
    }
  }

  // The same page once more, when what went on before has ended.
  function compareAgain(one) {
    const { settled } = one;
    one.settled = inDoubt(one, async () => {
      await settled;
      if (opened === one) {
        await compare(one, false);
      }
    });
    return one.settled;
  }

  // Something tells that what stands on the page may be old, e.g. the server refused what he pressed.
  function lookAgain() {
    if (!opened.isTyped && opened.reading !== null) {
      compareAgain(opened);
    }
  }

  // For a file of what stands on the page: it is compared with the server first, and drawn anew when it changed, also behind an open window.
  // → { oldSince: null, or when it was read while the server can't be asked }, or null when he went to another page meanwhile
  async function makeSure() {
    const one = opened;
    waitingPapers += 1;
    try {
      await compareAgain(one);
    } finally {
      waitingPapers -= 1;
    }
    if (one.failure !== null) {
      throw one.failure;
    }
    return opened === one ? { oldSince: one.old?.readAt ?? null } : null;
  }

  // ── 2.3 Opening a page ────────────────────────────────────────────────
  async function openWhenTrue(one, load, { readTrue }, allowing) {
    one.reading = await readTrue(load);
    if (await allowing) {
      one.reading = await readTrue(load);   // what he may see is not as before
    }
    if (opened === one) {
      drawAnswered(one);
    }
    if (one.failure !== null) {
      throw one.failure;
    }
  }

  // Reads the page and draws it. → { comparing }: whether what is drawn is still true comes later, and nobody waits for that but a tap.
  async function open(one, { page, connection, isForm }, recordId) {
    const load = async () => page.load?.(recordId);
    const allowing = beforeShowing();
    allowing.catch(() => {});   // told where it is waited for
    if (isForm) {
      await openWhenTrue(one, load, connection, allowing);
      return { comparing: undefined };
    }
    one.reading = await (connection === undefined ? readPlainly(load) : connection.read(load));
    if (opened !== one) {
      return { comparing: undefined };
    }
    drawReading(one);
    return { comparing: one.reading.isTogether ? compare(one, allowing) : inDoubt(one, () => compare(one, allowing)) };
  }

  async function show(address) {
    const [name, recordId] = address.split('/');
    const found = findPage(name);
    const isAnotherPage = found.name !== shownName;
    shownName = found.name;
    pages.current = found.page;
    readOn = todayText();
    showAsking(!isAnotherPage);   // what was there before stays until the answer comes
    onShown(shownName);
    if (isAnotherPage) {
      closeAllWindows();
      window.scrollTo({ top: 0, behavior: 'instant' });
      found.page.onOpen?.();
      if (found.page.load !== undefined) {
        view.innerHTML = loadingBox.text;
      }
    }
    const one = { isTyped: found.isTyped, reading: null, failure: null, old: null, doubts: 0, settled: null };
    opened = one;
    let comparing;
    const drawing = inDoubt(one, async () => {
      try {
        ({ comparing } = await open(one, found, recordId));
      } catch (error) {
        showFailure(error, one);
      }
    });
    one.settled = drawing.then(() => comparing);
    await drawing;
    if (opened === one && comparing === undefined) {
      showAsking(false);
    }
  }

  function readIfNewDay() {
    if (!document.hidden && pages.current?.hasPeriods && readOn !== todayText()) {
      pages.refresh();
    }
  }

  const openAddress = () => location.hash.slice(1);
  const pages = {
    current: null,
    // Reads the page's data again and draws it.
    refresh: () => show(openAddress()),
    // Draws it again from what was read before.
    redraw,
    lookAgain,
    makeSure,
    goTo: (address) => {
      if (openAddress() === address) {
        show(address);
      } else {
        location.hash = address;
      }
    },
    // Goes on to another address in place of this one, so the phone's back button doesn't come here again.
    goInstead: (address) => {
      history.replaceState(null, '', `#${address}`);
      return show(address);
    },
  };
  listenTo(view, pages, { isSure, untilSure });
  window.addEventListener('hashchange', pages.refresh);
  document.addEventListener('visibilitychange', readIfNewDay);
  window.addEventListener('focus', readIfNewDay);
  return pages;
}

// ════════════════════════════ END OF FILE ════════════════════════════
