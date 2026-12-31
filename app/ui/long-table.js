// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/long-table.js — a long table, drawn as far as he looks. A long list of cards is drawn by the same rule: ui/long-cards.js
//
//  A phone needs seconds to lay out the two thousand rows of the warehouse's report, and he sees ten of them. So the first rows are drawn at
//  once. Under them stands a second body of the table, unseen and as high as the others together (app.css), and more rows are drawn before he
//  comes to it.
//  ! What stands on the page tells how far he has looked. Whoever compares two drawings, or looks for a button, goes by all the rows (section 4).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT ISN'T DRAWN YET
//    2. A TABLE
//    3. DRAWING MORE
//    4. ALL THE ROWS, DRAWN OR NOT
// ══════════════════════════════════════════════════════════════════════
import { html } from './html.js';
import { groupBy } from './lists.js';

export const ROWS_AT_ONCE = 60;
const DRAWN_PX = 5000;   // the rows are drawn down to so far under the screen
const NEAR_PX  = 2000;   // more of them come as soon as he is so near to an unseen place

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT ISN'T DRAWN YET
// ──────────────────────────────────────────────────────────────────────
const UNSEEN = '[data-more-rows]';
const LONGEST_WAIT_MS = 60 * 60 * 1000;   // the rows of a window that never opened, e.g. because he left the page meanwhile, are forgotten then

let lastNumber = 0;
const written = new Map();       // the number of an unseen place → what it stands for { rows, draw, hands, atLeast, writtenAt }, until it is on the page
const missing = new WeakMap();   // the unseen place itself → the same, less the rows that were drawn meanwhile

// → the number that the unseen place of these rows carries: data-more-rows="…". draw(row) → html`…`
// hands: { onePx(unseen, count, round): how much of the page's height one of these so many rows takes there, by those that are drawn;
//   round: another number each time that the places of the page are measured, add(unseen, text): puts more before it }
// atLeast: when he comes near, no fewer than so many more are drawn
export function keepUnseen({ rows, draw, hands, atLeast = ROWS_AT_ONCE }) {
  lastNumber += 1;
  written.set(String(lastNumber), { rows, draw, hands, atLeast, writtenAt: Date.now() });
  return lastNumber;
}

// The unseen place is as high as the rows that it stands for, so the page is as long as with all of them.
function standFor(unseen, what) {
  missing.set(unseen, what);
  unseen.style.setProperty('--rows', what.rows.length);
}

// → the places that have come onto the page, or into this part, since the last time: from now on they stand for their rows
// ! What isn't there yet keeps its rows: a window may be written, and wait for one more answer while the page under it is drawn anew.
function takeNewPlaces(part = document) {
  if (written.size === 0) {
    return [];
  }
  const come = [...part.querySelectorAll(UNSEEN)].filter(({ dataset }) => written.has(dataset.moreRows));
  for (const unseen of come) {
    standFor(unseen, written.get(unseen.dataset.moreRows));
    written.delete(unseen.dataset.moreRows);
  }
  return come;
}

function forgetOld() {
  const oldest = Date.now() - LONGEST_WAIT_MS;
  [...written].filter(([, { writtenAt }]) => writtenAt < oldest).forEach(([number]) => written.delete(number));
}

// ──────────────────────────────────────────────────────────────────────
//  2. A TABLE
// ──────────────────────────────────────────────────────────────────────
const TABLE = {
  onePx: ({ previousElementSibling: drawn }) => drawn.offsetHeight / drawn.rows.length,
  add: ({ previousElementSibling: drawn }, text) => drawn.insertAdjacentHTML('beforeend', text),
};

// → a row with the longest cell of every column: each may come from another row. rows: [[cell, …]]; lettersOf(cell): of its longest line
export function widestCells(rows, lettersOf) {
  const widest = [...rows[0]];
  const letters = widest.map(lettersOf);
  for (const cells of rows) {
    cells.forEach((cell, column) => {
      const count = lettersOf(cell);
      if (count > letters[column]) {
        letters[column] = count;
        widest[column] = cell;
      }
    });
  }
  return widest;
}

// → html`…`: the body of a table. draw(row) → html`<tr>…</tr>`
// widest(rows) → a row with the longest text of every column. It stands in the unseen body, so no column changes its width when more rows come.
export function longBody(rows, { draw, widest }) {
  const first = html`<tbody>${rows.slice(0, ROWS_AT_ONCE).map(draw)}</tbody>`;
  const left = rows.slice(ROWS_AT_ONCE);
  if (left.length === 0) {
    return first;
  }
  return html`${first}<tbody data-more-rows="${keepUnseen({ rows: left, draw, hands: TABLE })}">${draw(widest(left))}</tbody>`;
}

// ──────────────────────────────────────────────────────────────────────
//  3. DRAWING MORE
// ──────────────────────────────────────────────────────────────────────
// Those on the page and in the windows over it, or in this part, from the top down
const unseenPlaces = (part = document) => [...part.querySelectorAll(UNSEEN)].filter((unseen) => missing.has(unseen));

// By the height of those that are drawn already
let round = 0;
function onePxOf(unseen) {
  const { rows, hands } = missing.get(unseen);
  return hands.onePx(unseen, rows.length, round);
}

// places: the unseen ones of the page, or of one window over it, from the top down
// → [{ unseen, count: how many of its rows fill what is empty there }], those that he is near to or that are over him
// ! A place that has just come is much higher than its rows (app.css). Those under it are near as soon as its rows stand there: they are told now,
// or the page would be laid out once more for each few of them.
function nearIn(places) {
  const near = [];
  let tooHighPx = 0;   // all the places over this one together
  for (const unseen of places) {
    const { top, height } = unseen.getBoundingClientRect();
    const rowPx = onePxOf(unseen);
    const emptyPx = window.innerHeight + DRAWN_PX - (top - tooHighPx);
    if (emptyPx > 0) {
      near.push({ unseen, count: Math.max(missing.get(unseen).atLeast, Math.ceil(emptyPx / rowPx)) });
    }
    tooHighPx += Math.max(0, height - rowPx * missing.get(unseen).rows.length);
  }
  return near;
}

// A window scrolls by itself: what is too high in the page under it moves nothing there.
function placesNear() {
  round += 1;
  return [...groupBy(unseenPlaces(), (unseen) => unseen.closest('.ovl')).values()].flatMap(nearIn);
}

// The next rows of this place, so many.
function drawMore(unseen, count) {
  const what = missing.get(unseen);
  const { rows, draw, hands } = what;
  hands.add(unseen, html`${rows.slice(0, count).map(draw)}`.text);
  if (count >= rows.length) {
    unseen.remove();
  } else {
    standFor(unseen, { ...what, rows: rows.slice(count) });
  }
}

// Each of these places becomes about as high as the rows that it stands for.
// ! First all are measured, then all are written: the page is laid out once for them, and not once for each. There may be thousands.
function giveHeights(places) {
  round += 1;
  const measured = places.map((unseen) => [unseen, onePxOf(unseen)]);
  measured.forEach(([unseen, rowPx]) => unseen.style.setProperty('--row-px', `${rowPx}px`));
}

// Those inside a card of another long list, e.g. the orders under a customer, get their height first: the others are measured by such cards.
function giveAllHeights() {
  const places = unseenPlaces();
  const lists = new Set(places.map(({ parentElement }) => parentElement));
  const isInCard = (element) => element !== null && (lists.has(element) || isInCard(element.parentElement));
  const inCards = new Set(places.filter(({ parentElement }) => isInCard(parentElement.parentElement)));
  giveHeights([...inCards]);
  giveHeights(places.filter((unseen) => !inCards.has(unseen)));
}

// Draws all that is near the screen, and all over it: he goes up over rows that have their real height, and nothing moves what he sees.
// come: the places that have just come onto the page. → those of them that still stand there, and those that came with the new rows
function drawNear(come) {
  const isNew = [...come];
  let near = placesNear();
  while (near.length > 0) {   // once more when the new rows are lower than those over them, or hold such a place themselves
    near.forEach(({ unseen, count }) => drawMore(unseen, count));
    isNew.push(...takeNewPlaces());
    near = placesNear();
  }
  giveAllHeights();
  return isNew.filter(({ isConnected }) => isConnected);
}

let nearScreen = null;   // tells when he comes near an unseen place (watchLongTables)

const drawAndWatch = (come = []) => drawNear(come).forEach((unseen) => nearScreen.observe(unseen));

// What has come onto the page since the last time is drawn as far as he looks.
function drawNew() {
  const come = takeNewPlaces();
  if (come.length > 0) {
    forgetOld();
    drawAndWatch(come);
  }
}

// Called once, when the program starts: every long table or list of cards that comes into the page, or into a window over it, is drawn as far
// as he looks.
export function watchLongTables() {
  const margin = `${NEAR_PX}px 0px`;
  nearScreen = new IntersectionObserver((entries) => {
    if (entries.some(({ isIntersecting, target }) => isIntersecting && target.isConnected)) {
      drawAndWatch();
    }
    // ! rootMargin counts for the page, and scrollMargin for a window that scrolls by itself and for the page once more. The browser tells only
    // of a change: were both together as far as DRAWN_PX, the unseen place would stay near, and no more rows would ever come.
  }, { rootMargin: margin, scrollMargin: margin });

  // ! This runs before the page is painted: he who had scrolled far down still sees the same rows when the page is drawn anew.
  new MutationObserver(drawNew).observe(document.body, { childList: true, subtree: true });
}

// ──────────────────────────────────────────────────────────────────────
//  4. ALL THE ROWS, DRAWN OR NOT
// ──────────────────────────────────────────────────────────────────────
// Two drawings of the same records are alike only with all of their rows: the numbers of the unseen places are others, and so is how far he looked.
const NUMBERS = / data-more-rows="(\d+)"/g;

// → what was drawn in this very turn, html`…`, as a text to compare with that of another drawing: each unseen place has its rows instead of its number
// ! No HTML to show. To let the browser read and write two thousand rows took ten times as long.
export function wholeText({ text }) {
  return text.replace(NUMBERS, (mark, number) => {
    const { rows, draw } = written.get(number);
    written.delete(number);
    return wholeText(html`${rows.map(draw)}`);
  });
}

// Draws every row that is missing in this copy. A row may hold a long list itself: then once more.
function drawRest(copy) {
  takeNewPlaces(copy);
  const places = unseenPlaces(copy);
  if (places.length > 0) {
    places.forEach((unseen) => drawMore(unseen, missing.get(unseen).rows.length));
    drawRest(copy);
  }
}

// → the HTML of an element of the page, with all of its rows
// ! They are drawn in a <template>, which is no part of the page: nothing is laid out there, and no photo is asked for.
export function wholeHtmlOf(element) {
  drawNew();   // ! what came onto the page in this very turn takes its own rows first
  const places = [...element.querySelectorAll(UNSEEN)];
  if (places.length === 0) {
    return element.outerHTML;
  }
  const copy = document.createElement('template');
  copy.innerHTML = element.outerHTML;
  const copied = [...copy.content.querySelectorAll(UNSEEN)];
  places.forEach((unseen, index) => {
    if (missing.has(unseen)) {   // else its rows were forgotten (forgetOld), and it stays as it is
      standFor(copied[index], missing.get(unseen));
    }
  });
  drawRest(copy.content);
  return copy.innerHTML;
}

// → the first row that isn't drawn yet and that isRow() knows by its text, in one of the places that isPlace() names: { unseen, count: of the rows
// down to it }, or undefined
function findUndrawn({ isPlace, isRow }) {
  for (const unseen of unseenPlaces().filter(isPlace)) {
    const { rows, draw } = missing.get(unseen);
    const index = rows.findIndex((row) => isRow(wholeText(html`${draw(row)}`)));
    if (index >= 0) {
      return { unseen, count: index + 1 };
    }
  }
  return undefined;
}

// Draws the lists on, from one such row to the next, until isThere(). e.g. the button that has the keyboard stands far under what he sees
// (ui/drawn-anew.js)
export function drawUntil(isThere, row) {
  while (!isThere()) {
    const next = findUndrawn(row);
    if (next === undefined) {
      return;   // it is in no list any more
    }
    drawMore(next.unseen, next.count);
    drawNew();
  }
}

// ════════════════════════════ END OF FILE ════════════════════════════
