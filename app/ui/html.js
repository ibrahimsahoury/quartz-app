// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/html.js — writing HTML safely.
//
//  html`<b>${name}</b>` escapes every value by itself, so a customer named «<b>» can't break a page.
//  A value may be text, a number, another html`…`, a list of them, or nothing (null, undefined, false).
//  wholeNumbers(text): for a text that may hold a document's number, a date or a car's plate.
// ══════════════════════════════════════════════════════════════════════
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export class Html {
  constructor(text) {
    this.text = text;
  }
  toString() {
    return this.text;
  }
}

function htmlOf(value) {
  if (value === null || value === undefined || value === false) {
    return '';
  }
  if (value instanceof Html) {
    return value.text;
  }
  if (Array.isArray(value)) {
    return value.map(htmlOf).join('');
  }
  return String(value).replace(/[&<>"']/g, (letter) => ESCAPES[letter]);
}

export function html(texts, ...values) {
  let text = texts[0];
  values.forEach((value, index) => {
    text += htmlOf(value) + texts[index + 1];
  });
  return new Html(text);
}

// Between Arabic words a date or a plate is turned around by the screen (23-12-2026), and a document's number is cut at its hyphen.
// → the same text with each of them whole and left to right; anything that is not a text comes back as it is.
// e.g. «فاتورة INV-0001 بتاريخ 2026-12-23», «لوحة 12-34567»
const WITH_HYPHENS = /([A-Za-z0-9]+(?:-[A-Za-z0-9]+)+)/;
const MOST_WHOLE_LETTERS = 24;   // all of them are shorter. A longer one, a reference that somebody pasted, goes on in the next line: nothing of it is cut

const lookOf = (piece) => (piece.length > MOST_WHOLE_LETTERS ? 'long' : 'whole');   // in app.css

export function wholeNumbers(content) {
  if (typeof content !== 'string') {
    return content;
  }
  const pieces = content.split(WITH_HYPHENS);   // every second piece is one of them
  return html`${pieces.map((piece, index) => (index % 2 === 0 ? piece : html`<bdi dir="ltr" class="${lookOf(piece)}">${piece}</bdi>`))}`;
}

// ════════════════════════════ END OF FILE ════════════════════════════
