// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/drawn-anew.js — draws a page anew, and the boxes that he types in stay his
//
//  A page is drawn anew under his hands: after his own tap or save, or because somebody else changed something. What he typed goes along with it.
//  The box that he is in never leaves the page, and everything around it is exchanged: so the keyboard and a calendar stay open, and he goes on in
//  the middle of a word or a date, on every phone. On a computer he goes on with Tab from the button that he pressed, also after a window.
//  ! When the page shows something else there than he knows, e.g. a price that another phone changed, its own box stands there: he looks first.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE BOXES OF A PAGE
//    2. AROUND THE BOX THAT HE IS IN
//    3. THE BUTTON THAT HAS THE KEYBOARD
//    4. THE KEYBOARD UNDER A WINDOW OR A NOTICE
//    5. DRAWING
// ══════════════════════════════════════════════════════════════════════
import { html } from './html.js';
import { drawUntil } from './long-table.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE BOXES OF A PAGE
// ──────────────────────────────────────────────────────────────────────
const BOXES = 'input:not([type="checkbox"], [type="radio"], [type="file"]), select, textarea';

// What tells one box from another: its form, its name and its marks (data-…)
const marksOf = (box) => JSON.stringify([box.form?.dataset.submit, box.name, box.dataset]);

// → Map of a name for every box in there → the box. e.g. '["saveLine","qty",{"takes":"pieces"}] 1', and 2 for another one with the same marks
function boxesIn(part) {
  const boxes = new Map();
  for (const box of part.querySelectorAll(BOXES)) {
    const marks = marksOf(box);
    let count = 1;
    while (boxes.has(`${marks} ${count}`)) {
      count += 1;
    }
    boxes.set(`${marks} ${count}`, box);
  }
  return boxes;
}

const isInIt = (box) => box === document.activeElement;
const isTypedIn = (box) => !box.matches('select') && box.value !== box.defaultValue;

// Does the new page show there what he knows? A page that follows what he types (data-input) shows just that; any other one what it showed before.
const isAsHeKnows = (box, again) => again.value === (box.dataset.input === undefined ? box.defaultValue : box.value);

// ──────────────────────────────────────────────────────────────────────
//  2. AROUND THE BOX THAT HE IS IN
// ──────────────────────────────────────────────────────────────────────
const IS_BUSY = 'data-is-busy';   // a form that is being sent (submitForm in ui/windows.js)

// older looks as newer from now on, e.g. the red frame of a wrong day. ! What he typed is no attribute, and stays: also half a date.
function takeLook(older, newer) {
  const names = new Set([...older.getAttributeNames(), ...newer.getAttributeNames()]);
  names.delete(IS_BUSY);   // it is still being sent
  for (const name of names) {
    const wanted = newer.getAttribute(name);
    if (wanted === null) {
      older.removeAttribute(name);
    } else if (wanted !== older.getAttribute(name)) {
      older.setAttribute(name, wanted);
    }
  }
}

// What stood beside older goes, and what stands beside newer comes.
function takeNeighbours(older, newer) {
  const going = [...older.parentElement.childNodes].filter((part) => part !== older);
  const coming = [...newer.parentElement.childNodes];
  const place = coming.indexOf(newer);
  older.before(...coming.slice(0, place));
  older.after(...coming.slice(place + 1));
  going.forEach((part) => part.remove());
}

// From the box up to the page: [[what stands there, what comes]…], or null when the new page is built in another way around it
function levelsOver(box, again, { view, next }) {
  const levels = [];
  let [older, newer] = [box, again];
  while (older !== view && newer !== next && older.tagName === newer.tagName) {
    levels.push([older, newer]);
    [older, newer] = [older.parentElement, newer.parentElement];
  }
  return older === view && newer === next ? levels : null;
}

// The list of a box may be another one now. ! His choice is set again: options that leave their list one by one are each chosen for a moment.
function takeChoices(box, again) {
  const chosen = box.value;
  box.replaceChildren(...again.childNodes);
  box.value = chosen;
}

function drawAround(box, levels) {
  if (box.matches('select')) {
    const [[, again]] = levels;
    takeChoices(box, again);
  }
  for (const [older, newer] of levels) {
    takeLook(older, newer);
    takeNeighbours(older, newer);
  }
}

// ──────────────────────────────────────────────────────────────────────
//  3. THE BUTTON THAT HAS THE KEYBOARD
// ──────────────────────────────────────────────────────────────────────
const BUTTONS = '[data-act], [data-go]';
const PRESSING_KEYS = ['Enter', ' '];

// What tells one line of a paper, or one photo of a line, from another is only its place: after the drawing another one may stand there.
const PLACE_MARKS = ['data-index', 'data-place'];

const marksOn = (button) => [...button.attributes].filter(({ name }) => name.startsWith('data-'));

// → { find(): all the buttons in the view that are like this one: on the same page (data-route, ui/pages.js) or in a window as this one is, with the
//   same marks (data-…) and no others, at whatever place, row: by what ui/long-table.js knows a row that isn't drawn yet and may have one of them }
// ! The browser finds them by itself. A page may have three thousand buttons, and to compare the marks of each here took 30 times as long.
// ! None of an unseen place: the row in it only keeps the columns of a long table as wide as they will be.
function buttonsLike(button, view) {
  const marks = marksOn(button);
  const known = marks.filter(({ name }) => !PLACE_MARKS.includes(name));
  const selector = known.map(({ name, value }) => `[${name}="${CSS.escape(value)}"]`).join('');
  const written = known.map(({ name, value }) => (value === '' ? name : html`${name}="${value}"`.text));
  const pageOf = (one) => one.closest('[data-route]')?.dataset.route;
  const page = pageOf(button);
  return {
    find: () => [...view.querySelectorAll(`${selector}:not([data-more-rows] *)`)]
      .filter((other) => marksOn(other).length === marks.length && pageOf(other) === page),
    row: { isPlace: (unseen) => pageOf(unseen) === page, isRow: (text) => written.every((mark) => text.includes(mark)) },
  };
}

// ! A key that he holds down presses again and again. It pressed the button that is gone, once, and not the new one that has the keyboard now.
function dropHeldKey(event) {
  if (event.repeat && PRESSING_KEYS.includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
  }
}

// → giveBack(), for when the page was drawn anew: the button that had the keyboard has it again. When it is gone, nothing has it.
// view: only a button in there; without it any one on the screen.
// ! There must be as many of them as before. When one line went, its «×» is that of the next line now: his next Enter would take that one too.
// ! He may have gone up from it since then: a long list is drawn as far as he looks, and now as far as that button too.
export function rememberKeyboard(view = document.body) {
  const button = document.activeElement;
  if (button?.matches?.(BUTTONS) !== true || !view.contains(button)) {
    return () => {};
  }
  const alike = buttonsLike(button, view);
  const before = alike.find();
  const isRingSeen = button.matches(':focus-visible');   // not after a finger or a mouse: then none comes now either
  return () => {
    if (document.activeElement !== document.body) {   // a screen put the keyboard into a box itself
      return;
    }
    drawUntil(() => alike.find().length >= before.length, alike.row);
    const now = alike.find();
    if (now.length !== before.length) {
      return;
    }
    const same = now[before.indexOf(button)];
    same.addEventListener('keydown', dropHeldKey);
    same.focus({ preventScroll: true, focusVisible: isRingSeen });
  };
}

// ──────────────────────────────────────────────────────────────────────
//  4. THE KEYBOARD UNDER A WINDOW OR A NOTICE
// ──────────────────────────────────────────────────────────────────────
// A notice stands over everything (ui/windows.js), and his keys are for its «حسناً». ! Whatever else would have the keyboard meanwhile, e.g. the
// button under a form that closes after saving, has it only when he has read that: his next Enter would press what he can't see.
let afterNotice = null;   // gives the keyboard then; null: there is no notice

// give(): puts the keyboard where it belongs, now or when he has read the notice
export function giveKeyboard(give) {
  if (afterNotice === null) {
    give();
  } else {
    afterNotice = give;
  }
}

// button: «حسناً» of a notice that comes up. → a function for when he has read it: whatever had the keyboard in an open window has it again, e.g. the
// ready answer of a question, and on a page the button like the one that had it. ! Never a box: a phone would open its letters over the page.
export function keepKeyboardOn(button) {
  const before = document.activeElement;
  const isInWindow = before?.matches?.('#modal-root :not(input, select, textarea)') === true;
  const giveToButton = rememberKeyboard();
  afterNotice = () => (isInWindow && document.contains(before) ? before.focus({ preventScroll: true }) : giveToButton());
  button.focus();
  return () => {
    const give = afterNotice;
    afterNotice = null;
    give();
  };
}

// For a window that opens. → a function for when it is closed: whatever had the keyboard has it again, a box too; and where the page was drawn
// anew under the window, the button like it.
export function rememberUnderWindow() {
  const focused = document.activeElement;
  const giveToButton = afterNotice ?? rememberKeyboard();
  return () => {
    if (afterNotice === null && document.contains(focused)) {
      focused.focus({ preventScroll: true });
    } else {
      giveKeyboard(giveToButton);   // ! after a notice never a box, as above
    }
  };
}

// ──────────────────────────────────────────────────────────────────────
//  5. DRAWING
// ──────────────────────────────────────────────────────────────────────
// content: the HTML of the page. isSamePage: this page stands in the view already, so his boxes go along.
// ! What a page hangs on its elements after a drawing (its onShown) may not hang on something around a box: that stays, and would get it twice.
function exchange(view, content, isSamePage) {
  const hisBoxes = isSamePage ? [...boxesIn(view)].filter(([, box]) => isInIt(box) || isTypedIn(box)) : [];
  if (hisBoxes.length === 0) {
    view.innerHTML = content;
    return;
  }
  const next = document.createElement('div');
  next.innerHTML = content;
  const newBoxes = boxesIn(next);
  let kept = null;   // the box that he is in, and the levels over it
  for (const [name, box] of hisBoxes) {
    const again = newBoxes.get(name);
    if (again === undefined || !isAsHeKnows(box, again)) {
      continue;
    }
    const levels = isInIt(box) ? levelsOver(box, again, { view, next }) : null;
    if (levels !== null) {
      kept = { box, levels };
    } else if (isTypedIn(box)) {
      again.value = box.value;
    }
  }
  if (kept === null) {
    view.replaceChildren(...next.childNodes);
  } else {
    drawAround(kept.box, kept.levels);
  }
}

// The same, and the keyboard goes along too.
export function drawAnew(view, content, isSamePage) {
  const giveBack = isSamePage ? rememberKeyboard(view) : () => {};
  exchange(view, content, isSamePage);
  queueMicrotask(giveBack);   // ! not at once: a long list is drawn as far as he looks a moment after the page (ui/long-table.js)
}

// ════════════════════════════ END OF FILE ════════════════════════════
