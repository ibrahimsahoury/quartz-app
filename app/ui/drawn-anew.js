// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/drawn-anew.js — draws a page anew, and the boxes that he types in stay his
//
//  A page is drawn anew under his hands: after his own tap or save, or because somebody else changed something. What he typed goes along with it.
//  The box that he is in never leaves the page, and everything around it is exchanged: so the keyboard and a calendar stay open, and he goes on in
//  the middle of a word or a date, on every phone.
//  ! When the page shows something else there than he knows, e.g. a price that another phone changed, its own box stands there: he looks first.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE BOXES OF A PAGE
//    2. AROUND THE BOX THAT HE IS IN
//    3. DRAWING
// ══════════════════════════════════════════════════════════════════════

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
//  3. DRAWING
// ──────────────────────────────────────────────────────────────────────
// content: the HTML of the page. isSamePage: this page stands in the view already, so his boxes go along.
// ! What a page hangs on its elements after a drawing (its onShown) may not hang on something around a box: that stays, and would get it twice.
export function drawAnew(view, content, isSamePage) {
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

// ════════════════════════════ END OF FILE ════════════════════════════
