// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/pages.js — opens pages by their address (#customers), and passes taps to the page that is open.
//
//  A page is an object:
//    load(recordId) reads what it needs from the database and keeps it (optional); #edit-order/5 gives it '5'
//    render()       → html`…`
//    onShown(view)  after it is on the screen (optional)
//    actions        {name: (element) => …} for data-act buttons, data-input boxes and data-submit forms
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. TAPS, TYPING, FORMS
//    2. PUTTING IT TOGETHER
// ══════════════════════════════════════════════════════════════════════
import { tellFailure } from '../data/connection.js';
import { html } from './html.js';
import { failureBox, loadingBox, togglePin } from './parts.js';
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
//  2. PUTTING IT TOGETHER
// ──────────────────────────────────────────────────────────────────────
// findPage(name) → {name, page} for the part of the address before '/': it may answer with another page than the one asked for (e.g. the login page).
// beforeShowing(): checked while the page loads; it throws when the page may not be shown any more.
export function createPages({ view, findPage, beforeShowing, onShown }) {
  let shownName = '';
  let showing = 0;   // grows with every page shown, so a slow answer never lands on a newer page

  function draw() {
    view.innerHTML = html`<div class="wrap" data-route="${shownName}">${pages.current.render()}</div>`.text;
    pages.current.onShown?.(view);
  }

  async function show(address) {
    const [name, recordId] = address.split('/');
    showing += 1;
    const thisShowing = showing;
    const found = findPage(name);
    const isAnotherPage = found.name !== shownName;
    shownName = found.name;
    pages.current = found.page;
    onShown(shownName);
    if (isAnotherPage) {
      closeAllWindows();
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (found.page.load !== undefined) {
        view.innerHTML = loadingBox.text;
      }
    }
    try {
      await Promise.all([found.page.load?.(recordId), beforeShowing()]);
      if (thisShowing === showing) {
        draw();
      }
    } catch (error) {
      tellFailure(error, (text) => {
        if (thisShowing === showing) {
          view.innerHTML = failureBox(text).text;
        }
      });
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
  return pages;
}

// ════════════════════════════ END OF FILE ════════════════════════════
