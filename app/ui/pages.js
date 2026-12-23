// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/pages.js — opens pages by their address (#customers), and passes taps to the page that is open.
//
//  A page is an object:
//    load(recordId) reads what it needs from the database and keeps it (optional); #edit-order/5 gives it '5'
//    render()       → html`…`
//    onShown(view)  after it is on the screen (optional)
//    hasPeriods     true when «اليوم», «شهر»… are chosen on it: it is read again when he comes back to the program on another day (optional)
//    actions        {name: (element) => …} for data-act buttons, data-input boxes and data-submit forms
//
//  A page that was read before is drawn at once from the memory (data/memory.js), and again when the server answers something else.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. TAPS, TYPING, FORMS
//    2. DRAWN FROM THE MEMORY
//    3. PUTTING IT TOGETHER
// ══════════════════════════════════════════════════════════════════════
import { tellFailure } from '../data/connection.js';
import { html } from './html.js';
import { failureBox, loadingBox, togglePin } from './parts.js';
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

function listenTo(view, pages) {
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
      runOnce(element, () => runSafely(() => pages.current.actions[element.dataset.act](element)));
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
    submitForm(form, () => pages.current.actions[form.dataset.submit](form));
  });
}

// ──────────────────────────────────────────────────────────────────────
//  2. DRAWN FROM THE MEMORY
// ──────────────────────────────────────────────────────────────────────
// For a page without a memory, e.g. the login page. The answer is that of read() in data/memory.js.
async function readFromServer(load) {
  await load();
  return { readAt: null, isOther: false, readAgain: load };
}

const LOOK_AGAIN_MS = 300;

// He has a window open, or writes in a box of the page: drawing it anew now would disturb him.
function isBusy(view) {
  const hasWindow = document.body.classList.contains('locked');
  const focused = document.activeElement;
  return hasWindow || (view.contains(focused) && focused.matches('input, select, textarea'));
}

async function untilFree(view, isOpen) {
  while (isOpen() && isBusy(view)) {
    await new Promise((resolve) => { setTimeout(resolve, LOOK_AGAIN_MS); });
  }
}

// Over a page that could not be compared with the server. e.g. «لا يوجد اتصال بالإنترنت. … ما تراه وصل إلى هاتفك الساعة 3:20 م.»
const oldPageLine = (message, readAt) => html`<p class="old-page" role="status">${message}
  ما تراه وصل إلى هاتفك الساعة <bdi dir="rtl">${clockText(readAt)}</bdi>.</p>`;

// ──────────────────────────────────────────────────────────────────────
//  3. PUTTING IT TOGETHER
// ──────────────────────────────────────────────────────────────────────
// findPage(name) → {name, page, read, isForm} for the part of the address before '/': it may answer with another page than the one asked
//   for (e.g. the login page). read: how it is read with the memory (optional). isForm: work begins on it, so it is drawn only when the
//   server has answered.
// beforeShowing(): checked while the page loads; it throws when the page may not be shown any more. → true when what he may do is not as before
export function createPages({ view, findPage, beforeShowing, onShown }) {
  let shownName = '';
  let showing = 0;     // grows with every page shown, so a slow answer never lands on a newer page
  let topLine = null;  // over the page: what he sees is old
  let readOn = '';     // the day on which the page was read

  function draw() {
    view.innerHTML = html`<div class="wrap" data-route="${shownName}">${topLine}${pages.current.render()}</div>`.text;
    pages.current.onShown?.(view);
  }

  // Draws the page with the server's answers. When he may not open it any more, another one stands at this address.
  function drawAnswered() {
    const [name] = openAddress().split('/');
    if (findPage(name).name === shownName) {
      draw();
    } else {
      pages.refresh();
    }
  }

  function showFailure(error, isOpen) {
    tellFailure(error, (text) => {
      if (isOpen()) {
        view.innerHTML = failureBox(text).text;
      }
    });
  }

  // Reads the page and draws it: from the memory when all of it is there. isOpen(): he did not go on to another one meanwhile
  async function fill({ page, read = readFromServer, isForm = false }, recordId, isOpen) {
    const allowing = beforeShowing();
    allowing.catch(() => {});   // told below, where it is waited for
    const reading = await read(async () => page.load?.(recordId));
    if (reading.readAt !== null && !isForm) {
      compare(reading, allowing, isOpen);   // nobody waits for it: the page is there
      return;
    }
    const isToRead = (await Promise.all([reading.isOther, allowing])).includes(true);
    if (isToRead && isOpen()) {
      await reading.readAgain();
    }
    if (isOpen()) {
      drawAnswered();
    }
  }

  // Answers of different moments may not fit together, e.g. an order whose customer is gone. → false: then it waits for the server
  function drawKept() {
    try {
      draw();
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  // Draws what was read before, and draws it anew when the server says something else now.
  async function compare({ readAt, isOther, readAgain }, allowing, isOpen) {
    if (!isOpen()) {
      return;
    }
    const isDrawn = drawKept();
    view.classList.add('asking');
    try {
      const isToRead = (await Promise.all([isOther, allowing])).includes(true) || !isDrawn;
      if (!isToRead) {
        return;
      }
      if (isBusy(view)) {
        view.classList.remove('asking');   // the server answered: now it waits for him
      }
      await untilFree(view, isOpen);
      if (isOpen()) {
        await readAgain();
      }
      if (isOpen()) {
        drawAnswered();
      }
    } catch (error) {
      if (!isDrawn || !error.isOffline) {
        showFailure(error, isOpen);
        return;
      }
      await untilFree(view, isOpen);
      if (isOpen()) {
        topLine = oldPageLine(error.message, readAt);
        draw();
      }
    } finally {
      if (isOpen()) {
        view.classList.remove('asking');
      }
    }
  }

  async function show(address) {
    const [name, recordId] = address.split('/');
    showing += 1;
    const thisShowing = showing;
    const isOpen = () => thisShowing === showing;
    const found = findPage(name);
    const isAnotherPage = found.name !== shownName;
    shownName = found.name;
    pages.current = found.page;
    readOn = todayText();
    topLine = null;
    view.classList.remove('asking');
    onShown(shownName);
    if (isAnotherPage) {
      closeAllWindows();
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (found.page.load !== undefined) {
        view.innerHTML = loadingBox.text;
      }
    }
    try {
      await fill(found, recordId, isOpen);
    } catch (error) {
      showFailure(error, isOpen);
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
    redraw: draw,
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
  listenTo(view, pages);
  window.addEventListener('hashchange', pages.refresh);
  document.addEventListener('visibilitychange', readIfNewDay);
  window.addEventListener('focus', readIfNewDay);
  return pages;
}

// ════════════════════════════ END OF FILE ════════════════════════════
