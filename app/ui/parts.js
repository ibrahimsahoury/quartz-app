// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/parts.js — the pieces every page is made of. Each returns html`…`; the looks are in ../css.
//
//  data-go="page" opens a page; data-act="name" runs that action of the page or window (ui/pages.js, ui/windows.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. PICTURES
//    2. PAGE
//    3. FIELDS
// ══════════════════════════════════════════════════════════════════════
import { countText } from './counts.js';
import { html, wholeNumbers } from './html.js';
import { smallIcon } from './icons.js';
import { longBody, widestCells } from './long-table.js';
import { DEFINITIONS } from './places.js';
import { BALANCE_DIGITS, clockText, dayText } from './text.js';

// ──────────────────────────────────────────────────────────────────────
//  1. PICTURES
// ──────────────────────────────────────────────────────────────────────
// The raised pictures of the look, e.g. picture('defs-colors.webp')
const PICTURES = new URL('../../img/look/', import.meta.url).pathname;
export const pictureAddress = (fileName) => `${PICTURES}${fileName}`;
export function picture(fileName) {
  return html`<img class="art" src="${pictureAddress(fileName)}" alt="" decoding="async" draggable="false">`;
}

// A record's own photo, or the picture that stands for it. size: 'sm', '' or 'lg'
export function photoOr(photoAddress, fileName, size = '') {
  if (photoAddress) {
    return html`<img class="pimg ${size}" src="${photoAddress}" alt="" loading="lazy">`;
  }
  return html`<span class="pimg ${size}">${picture(fileName)}</span>`;
}

// A colour's circle. No colour = «بدون لون». size: '', 'md' or 'lg'
export function swatch(color, size = 'lg') {
  if (color === null) {
    return html`<span class="sw ${size} none"></span>`;
  }
  let kind = '';
  if (color.is_transparent) {
    kind = 'clear';
  } else if (color.is_multi) {
    kind = 'multi';
  }
  return html`<span class="sw ${size} ${kind}" style="--sw:${color.hex || 'transparent'}"></span>`;
}

// A button's words; a « ✓» at their end is drawn as the small tick before them: «تم القبض ✓»
const TICK = ' ✓';
export const buttonText = (words) => (words.endsWith(TICK) ? html`${smallIcon('check')}${words.slice(0, -TICK.length)}` : words);

// ──────────────────────────────────────────────────────────────────────
//  2. PAGE
// ──────────────────────────────────────────────────────────────────────
// A page (see places.js) and those above it, the highest first
const pathTo = (page) => (page === undefined ? [] : [...pathTo(page.parent), page]);
const opening = ({ go, act }) => (act === undefined ? html`data-go="${go}"` : html`data-act="${act}"`);
// One place of the path. The arrow goes with the word after it: when the path takes a second line, that line begins with «‹», as drawn
const pathStep = (words, isFirst) => (isFirst ? words : html`<span class="step"><span class="sep" aria-hidden="true">‹</span>${words}</span>`);

// parent: the page above, or null for a main page. here: its name in the path, when it is not the title. under: a line under the title.
// add: may he add something here? Then the round «إضافة» stands in the corner beside the title, at the same place on every page, and `buttons`
// stand in the middle under the title.
export function pageHead({ title, parent = null, here = title, buttons = null, under = null, add = false }) {
  const path = parent && html`
    <div class="crumbbar">
      <button type="button" class="btn back" ${opening(parent)}>${smallIcon('back')}رجوع</button>
      <nav class="crumbs" aria-label="المسار">
        ${pathTo(parent).map((page, index) => pathStep(html`<button type="button" ${opening(page)}>${wholeNumbers(page.title)}</button>`, index === 0))}
        ${pathStep(html`<span class="cur">${wholeNumbers(here)}</span>`, false)}</nav>
    </div>`;
  return html`${path}
    <div class="head ${parent === DEFINITIONS && 'of-list'}">
      <div class="ht"><h1>${wholeNumbers(title)}</h1>${under && html`<p class="sub">${wholeNumbers(under)}</p>`}</div>
      ${add && addButton()}${buttons && html`<div class="hacts">${buttons}</div>`}
    </div>`;
}

// «+ 5 −»: a quantity changed by a tap (the actions `more` and `fewer`) or typed. box: html`…`, the attributes of its box
export const qtyStepper = (box) => html`<span class="stepper nv-step"><button type="button" data-act="more" aria-label="زيادة الكمية">+</button>
  <input type="text" name="qty" inputmode="numeric" data-takes="pieces" autocomplete="off" aria-label="الكمية" ${box}>
  <button type="button" data-act="fewer" aria-label="إنقاص الكمية">−</button></span>`;

const addButton = () => html`<button type="button" class="btn primary add-round" data-act="add">${smallIcon('plus')}<span>إضافة</span></button>`;

export function tile({ go, title, image, count = '' }) {
  return html`<div class="tile hub" role="button" tabindex="0" data-go="${go}">
    <span class="ibox">${picture(image)}</span><span class="t">${title}</span>
    ${count !== '' && html`<span class="cnt">${count}</span>`}</div>`;
}

// A record's card. lines: [html`…`]; buttons: [{act, label, isDanger, isMain}]; place: its number in the list, shown in a corner;
// corner: what is in the other corner
export function card({ id, name, visual, lines, buttons, classes = '', place = null, corner = null }) {
  return html`<div class="card ${classes}" data-card="${id}">
    ${place !== null && html`<span class="seqn">تسلسل ${place}</span>`}${corner && html`<span class="ctag">${corner}</span>`}
    <div class="cbody"><div class="cvis">${visual}</div><div class="cname">${name}</div>
      ${lines.map((line) => html`<div class="cline">${line}</div>`)}</div>
    ${buttons.length > 0 && html`<div class="cacts">${buttons.map((button) => html`
      <button type="button" class="btn sm ${button.isDanger && 'danger'} ${button.isMain && 'primary'}" data-act="${button.act}"
        data-id="${id}">${button.label}</button>`)}
    </div>`}</div>`;
}

// Facts beside each other, with a dot between two of them. facts: [a text, html`…`, or nothing for one that is left out]
// ! The dot is drawn in the space between them: where the line breaks the space goes, so no line begins or ends with a dot
export const factLine = (facts) => facts.filter(Boolean).map((fact, index) => html`${index > 0 && html`<i class="dot"> </i>`}<span class="fact">${fact}</span>`);

// Over the cards of records that can be stopped, e.g. «7 موظفين · موقوف واحد»
export function countLine(records, noun, stoppedNoun = 'stopped') {
  const stoppedCount = records.filter((record) => record.stopped_at !== null).length;
  return html`<p class="countline">${countText(records.length, noun)}${stoppedCount > 0 && ` · ${countText(stoppedCount, stoppedNoun)}`}</p>`;
}

// The buttons of a record that can be stopped, for whoever has the keys.
export function recordButtons({ record, mayEdit, mayDelete }) {
  const buttons = [];
  if (mayDelete) {
    buttons.push({ act: 'stop', label: record.stopped_at === null ? 'إيقاف' : 'تشغيل' });
  }
  if (mayEdit) {
    buttons.push({ act: 'edit', label: 'تعديل' });
  }
  if (mayDelete) {
    buttons.push({ act: 'delete', label: 'حذف', isDanger: true });
  }
  return buttons;
}

// One of several choices, e.g. the kinds above the suppliers. list: [{value, label, count}]; count may be left out
export function chips(list, chosen, act) {
  return html`<div class="chips" role="group">${list.map(({ value, label, count }) => html`
    <button type="button" class="chip ${value === chosen && 'on'}" data-act="${act}" data-value="${value}"
      aria-pressed="${String(value === chosen)}">${label}${count !== undefined && html` <span class="cn">${count}</span>`}</button>`)}</div>`;
}

// A few choices joined in one bar. list: [{value, label}]
export function segments(list, chosen, act) {
  return html`<div class="seg" role="group">${list.map(({ value, label }) => html`
    <button type="button" class="${value === chosen && 'on'}" data-act="${act}" data-value="${value}"
      aria-pressed="${String(value === chosen)}">${label}</button>`)}</div>`;
}

// A longer hint has no room in a search box on most phones in the letters of what is typed: there it is written smaller (css/look-details.css)
const MOST_HINT_LETTERS = 34;
export const hintLook = (placeholder) => (placeholder.length > MOST_HINT_LETTERS ? 'long-hint' : '');

// Its × is worked by ui/boxes.js.
export function searchBox(typed, placeholder) {
  return html`<div class="search ${hintLook(placeholder)}">${smallIcon('search', 21, 'sic')}
    <input type="search" data-input="search" value="${typed}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off">
    <button type="button" class="sclear" data-clear-search aria-label="مسح البحث" ${typed === '' && 'hidden'}>×</button></div>`;
}

// A row of a table(). A cell is a text, html`…`, or { content, look, span }; look: of the whole row (a row without one is striped)
export const tableRow = (cells, look = '') => ({ cells, look });
const cellOf = (cell) => (cell?.content === undefined ? html`<td>${wholeNumbers(cell)}</td>`
  : html`<td class="${cell.look ?? ''}" colspan="${cell.span ?? 1}">${wholeNumbers(cell.content)}</td>`);
const drawRow = ({ cells, look }) => html`<tr ${look !== '' && html`class="${look}"`}>${cells.map(cellOf)}</tr>`;

// How many letters of a cell he reads: a tag is none of them
const TAGS = /<[^>]*>/g;
const lettersOf = (cell) => html`${cell?.content ?? cell}`.text.replace(TAGS, '').length;
const widestRow = (rows) => tableRow(widestCells(rows.map(({ cells }) => cells), lettersOf));

// titles: ['الصنف', { title: 'الوزن', under: 'كغ' }]; rows: [[cell, …]] or [tableRow(…)], and false for a row that isn't there;
// foot: the cells of the last line, or null. However many rows it has, only those that he comes near are drawn (ui/long-table.js).
export function table({ label, titles, rows, foot = null, classes = '' }) {
  const titleOf = (title) => (typeof title === 'string' ? title : html`${title.title}<small>${title.under}</small>`);
  const all = rows.filter((row) => row !== false).map((row) => (Array.isArray(row) ? tableRow(row) : row));
  return html`<div class="qtbl-wrap"><table class="qtbl ${classes}" aria-label="${label}">
    <thead><tr>${titles.map((title) => html`<th scope="col">${titleOf(title)}</th>`)}</tr></thead>
    ${longBody(all, { draw: drawRow, widest: widestRow })}${foot && html`<tfoot>${drawRow(tableRow(foot))}</tfoot>`}</table></div>`;
}

// The hour of a moment. ! It stands in a box that reads from the right: among numbers, which read from the left, «ص» or «م» would jump before it
export const clock = (moment) => html`<bdi dir="rtl" class="whole">${clockText(moment)}</bdi>`;
// e.g. «2026-12-22 09:15 ص», read from the right. In a narrow box the hour goes under the day, and each of them stays whole
export const dayAndClock = (moment) => html`<bdi dir="ltr">${dayText(new Date(moment))}</bdi> ${clock(moment)}`;

// While something is being read, and when it could not be read: the button reads the page again.
export const loadingBox = html`<div class="empty" role="status"><p>جارٍ التحميل…</p></div>`;
export const failureBox = (message) => html`<div class="empty"><p>${wholeNumbers(message)}</p>
  <button type="button" class="btn" data-act="try-again">إعادة المحاولة</button></div>`;

// Over a page that could not be compared with the server. e.g. «لا يوجد اتصال بالإنترنت. … ما تراه وصل إلى هاتفك الساعة 3:20 م.»
export const oldPageLine = ({ error, readAt }) => html`<p class="old-page" role="status">${error.message}
  ما تراه وصل إلى هاتفك الساعة ${clock(readAt)}.</p>`;

export function emptyBox(text) {
  return html`<div class="empty">${picture('empty.webp')}<p>${wholeNumbers(text)}</p></div>`;
}

// ──────────────────────────────────────────────────────────────────────
//  3. FIELDS
// ──────────────────────────────────────────────────────────────────────
const optionalMark = html` <span class="opt-t">(اختياري)</span>`;

// What each kind of box asks of the phone's keyboard. A box for a number says in data-takes what it takes: ui/typing.js keeps anything else out.
// ! It gets no maxlength: the browser cuts a pasted number at its end without a word, e.g. 1,000,000.125 → 1,000,000.12
const NUMBER_KINDS = {
  digits: html`type="text" inputmode="numeric" dir="ltr" data-takes="digits"`,
  amount: html`type="text" inputmode="decimal" dir="ltr" data-takes="amount"`,
  sum:    html`type="text" inputmode="decimal" dir="ltr" data-takes="amount" data-most="${BALANCE_DIGITS}"`,   // the balance of an account
  phone:  html`type="tel" inputmode="tel" dir="ltr" data-takes="phone"`,
  plate:  html`type="text" dir="ltr" data-takes="plate"`,
};
const TEXT_KINDS = {
  text:   html`type="text"`,
  latin:  html`type="text" dir="ltr" autocapitalize="none" autocorrect="off" spellcheck="false"`,
  code:   html`type="text" dir="ltr" autocapitalize="characters" autocorrect="off" spellcheck="false"`,   // the number of an item: letters and digits
  email:  html`type="email" inputmode="email" dir="ltr" autocapitalize="none" autocorrect="off" spellcheck="false"`,
};

// A box that opens a window to choose in. chosen: the words of what was chosen, or null; none: the words until then
export const pickerField = ({ label, act, chosen, none = '' }) => html`<div class="sl-field"><span class="sl-lbl">${label}</span>
  <button type="button" class="sl-picker ${chosen === null && 'unset'}" data-act="${act}" aria-haspopup="dialog"><span>${chosen ?? none}</span>
    <span aria-hidden="true">${smallIcon('chevron-down')}</span></button></div>`;

// The boxes for a quantity and for an amount that a screen draws itself, without their name, value and label
export const PIECES_BOX = html`type="text" inputmode="numeric" dir="ltr" data-takes="pieces" autocomplete="off"`;
export const AMOUNT_BOX = html`${NUMBER_KINDS.amount} autocomplete="off"`;

// maxLength: the most letters, or digits with the kind 'digits'. An amount, a sum, a phone and a plate have their own limit
export function textField({ name, label, value = '', kind = 'text', placeholder = '', maxLength = 80, isOptional = false, unit = '',
  isLocked = false, note = '', warning = '', classes = '', autocomplete = 'off' }) {
  const isNumber = kind in NUMBER_KINDS;
  const limit = isNumber ? kind === 'digits' && html`data-most="${maxLength}"` : html`maxlength="${maxLength}"`;
  const box = html`<input name="${name}" ${isNumber ? NUMBER_KINDS[kind] : TEXT_KINDS[kind]} value="${value}" placeholder="${placeholder}" ${limit}
    autocomplete="${autocomplete}" ${isLocked && 'readonly'}>`;
  return html`<label class="${classes}"><span class="lbl-t">${label}${isOptional && optionalMark}</span>
    ${unit === '' ? box : html`<span class="inrow">${box}<span class="unit">${unit}</span></span>`}
    ${note !== '' && html`<span class="hint">${wholeNumbers(note)}</span>`}
    ${warning !== '' && html`<span class="fmsg warn">${wholeNumbers(warning)}</span>`}</label>`;
}

// e.g. '2026-12-31' → '31/12/2026'
export const writtenDay = (day) => (day === '' ? 'يوم/شهر/سنة' : day.split('-').reverse().join('/'));

// A day's box, with the day written over it: the phone's own «mm/dd/yyyy» confused him (owner's decision). ui/boxes.js keeps it right.
// attributes: html`…` of the box, e.g. its name
export const dateBox = (day, attributes) => html`<span class="qdate"><input type="date" value="${day}" ${attributes}>
  <span class="qdate-t ${day === '' && 'ph'}" aria-hidden="true">${writtenDay(day)}</span></span>`;

export function notesField(value) {
  return html`<label class="pp-wide"><span class="lbl-t">ملاحظات${optionalMark}</span>
    <textarea name="notes" rows="2" maxlength="300">${value}</textarea></label>`;
}

export function options(list, chosen) {
  return list.map(({ value, label }) => html`<option value="${value}" ${value === chosen && 'selected'}>${label}</option>`);
}

// addAct: the action of a «+ إضافة» beside the list, or '' for none.
export function selectField({ name, label, list, chosen, isOptional = false, addAct = '', classes = '' }) {
  return html`<div class="pp-area-row ${classes}">
    <label><span class="lbl-t">${label}${isOptional && optionalMark}</span><select name="${name}">${options(list, chosen)}</select></label>
    ${addAct !== '' && html`<button type="button" class="btn sm ghost" data-act="${addAct}">${smallIcon('plus')}إضافة</button>`}</div>`;
}

export function checkField({ name, label, isChecked, look = 'check' }) {
  return html`<label class="${look}"><input type="checkbox" name="${name}" ${isChecked && 'checked'}> ${label}</label>`;
}

// The eye beside it is worked by ui/pages.js and ui/windows.js (togglePin).
export function pinField({ name, label, hint = '', placeholder = '', autocomplete = 'new-password' }) {
  return html`<label class="pinf"><span class="lbl-t">${label}</span>
    <span class="pinw"><input type="password" name="${name}" inputmode="numeric" dir="ltr" data-takes="digits" data-most="12" data-pin autocomplete="${autocomplete}"
      placeholder="${placeholder}">
      <button type="button" class="pineye" data-act="toggle-pin" aria-label="إظهار الرقم السري">${smallIcon('eye')}</button></span>
    ${hint !== '' && html`<span class="hint">${hint}</span>`}</label>`;
}

export function togglePin(button) {
  const box = button.parentElement.querySelector('input');
  const isHidden = box.type === 'password';
  box.type = isHidden ? 'text' : 'password';
  button.setAttribute('aria-label', isHidden ? 'إخفاء الرقم السري' : 'إظهار الرقم السري');
  button.innerHTML = smallIcon(isHidden ? 'eye-off' : 'eye').text;
}

// ════════════════════════════ END OF FILE ════════════════════════════
