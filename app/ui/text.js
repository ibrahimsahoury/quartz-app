// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/text.js — reading what people type: Arabic digits, spaces, amounts, phones, PINs, and searching; writing days and hours.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. CLEANING
//    2. DAYS AND HOURS
//    3. SEARCHING AND SORTING
//    4. CHECKING A BOX
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from '../data/connection.js';
import { EXACT_BELOW, FILS_IN_DINAR, wholeFils } from './exact.js';

// ──────────────────────────────────────────────────────────────────────
//  1. CLEANING
// ──────────────────────────────────────────────────────────────────────
const AMOUNT_DECIMALS = 3;
const ARABIC_DIGITS  = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

// e.g. '٠٧٩' → '079', '١٫٥' → '1.5', '١٬٥٠٠' → '1,500'
export function latinDigits(text) {
  return text
    .replace(/[٠-٩]/g, (digit) => ARABIC_DIGITS.indexOf(digit))
    .replace(/[۰-۹]/g, (digit) => PERSIAN_DIGITS.indexOf(digit))
    .replaceAll('٫', '.')
    .replaceAll('٬', ',');
}

// Without the invisible marks that a phone's keyboard or a copied text brings: of the direction, of joining, and of where a word may break
export const withoutMarks = (text) => text.replace(/[\u00AD\u034F\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');

// Without those, with single spaces, and each letter in one piece: some keyboards and copied texts have a hamza as a letter of its own.
export const cleanText = (text) => withoutMarks(text).normalize('NFC').replace(/\s+/g, ' ').trim();

// A comma parts thousands and nothing else. ! '1,5' stays as it is, so it is no number: it may mean 1.5, and must not become 15.
const WITH_THOUSANDS = /^\d{1,3}(,\d{3})+(\.\d*)?$/;
const withoutThousands = (typed) => (WITH_THOUSANDS.test(typed) ? typed.replaceAll(',', '') : typed);

// A whole number in latin digits, or null when it is something else. e.g. '٠١٢' → 12, '1,500' → 1500, '' or '1.5' or '-1' → null
export function wholeNumber(text) {
  const typed = withoutThousands(latinDigits(text).trim());
  return /^\d+$/.test(typed) ? Number(typed) : null;
}

// The same, below zero too. e.g. '-١٢' → -12, '−1,500' → -1500, '-' or '2.5' → null; '2,5' and '1 5' → null too, never 25 and 15
export function wholeBalance(text) {
  const typed = text.trim();
  const isBelowZero = /^[-−]/.test(typed);
  const pieces = wholeNumber(isBelowZero ? typed.slice(1) : typed);
  return isBelowZero && pieces !== null ? -pieces : pieces;
}

// The most that a box for pieces takes: 7 digits (owner's decision). ! The database refuses more too: private.refuse_large_quantities().
export const PIECES_DIGITS = 7;
export const MAX_PIECES = 10 ** PIECES_DIGITS - 1;
export const STOCK_DIGITS = 8;   // of an opening stock, which may be below zero
// The digits of a box where he counts what the program holds: all of them, when that is from before the limit. e.g. 12 → 7, 10000000 → 8
export const digitsToCount = (held, limit = PIECES_DIGITS) => Math.max(limit, String(Math.abs(held)).length);
// The most pieces that one line of a paper may come to. held: what the paper holds of it as it is saved, 0 for a new line.
// ! What is from before the limit stays or goes down, and never grows: the database has the same rule, private.refuse_above().
export const mostPieces = (held) => Math.max(MAX_PIECES, held);

// e.g. 1500.5 → '1,500.5'. JavaScript has a −0 (0 taken away from nothing) and would write it «-0»
// ! An amount that is not known (null) must never read as 0. One formatter for all: a report writes ten thousand amounts.
const IN_ENGLISH = new Intl.NumberFormat('en', { maximumFractionDigits: AMOUNT_DECIMALS });
export function amountText(amount) {
  if (typeof amount !== 'number') {
    throw new TypeError(`not an amount: ${amount}`);
  }
  return IN_ENGLISH.format(amount === 0 ? 0 : amount);
}

// To the fils, so 3 × 1.35 is 4.05 and not 4.050000000000001. A weight in kilos too: to the gram.
// ! For one amount, a product, or a sum inside one paper. A balance and the sum of many papers go through sumOf(): rounded only after they were
//   added up or taken away, millions of millions end a fils away.
export const roundAmount = (amount) => wholeFils(amount) / FILS_IN_DINAR;

// An amount, to the fils, or null when it is no number (yet). ! Never made to fit: 0.5005 is refused, not saved as an amount that he didn't type.
// e.g. '1,500' → 1500, '٢٫٥' → 2.5, '.5' → 0.5, '' or '1,5' or '1.2345' → null
const AMOUNT = /^(?=.*\d)\d{0,9}(\.\d{0,3})?$/;
export function amountOrNull(text) {
  const typed = withoutThousands(latinDigits(text).trim());
  return AMOUNT.test(typed) ? Number(typed) : null;
}
// The same while he is typing: what is no number yet counts as nothing. e.g. '1,200' → 1200, '5x' → 0
export const typedAmount = (text) => amountOrNull(text) ?? 0;

// The balance of an account is the sum of many papers, so its box takes more than the box for one amount: all that is counted to the fils.
// e.g. '4,399,999,560,000.021' → 4399999560000.021, '8796093022208' → null
export const BALANCE_DIGITS = 13;
const BALANCE = /^(?=.*\d)\d*(\.\d{0,3})?$/;
export function balanceOrNull(text) {
  const typed = withoutThousands(latinDigits(text).trim());
  return BALANCE.test(typed) && Number(typed) < EXACT_BELOW ? Number(typed) : null;
}

// ! Added up as whole fils: a computer holds most amounts only nearly (0.1), and over hundreds of large invoices what is missing grows to a fils.
// rows: anything, or the amounts themselves. e.g. what is left of a debt: sumOf([debt, -paid])
export const sumOf = (rows, amountIn = (amount) => amount) => rows.reduce((sum, row) => sum + wholeFils(amountIn(row)), 0) / FILS_IN_DINAR;

// A BigInt, because an amount × a big one is longer than a usual number holds exactly.
const filsOf = (amount) => BigInt(wholeFils(amount));

// An amount spread over parts by their values, in whole fils: what a share has under a fils is cut off, and the fils that are left go one
// each to the parts that lost the most. So no share is below zero or more than its part, and together they are the amount. Parts worth nothing get 0.
// amount: not below zero. parts: [{ id, value }] → their shares. e.g. 90 over 60 and 40 → 54 and 36 · 0.002 over four parts of 1 → 0.001, 0.001, 0 and 0
// ! id: a text that never changes. Of two parts that lost the same, the smaller id gets the fils: in the order of the screen the owner would move
// a fils of an old invoice from one item to another whenever he moves a family.
const byLoss = (first, second) => Number(second.lost - first.lost) || (first.id < second.id ? -1 : Number(first.id > second.id));

export function spreadAmount(amount, parts) {
  const values = parts.map(({ value }) => filsOf(value));
  const total = values.reduce((sum, fils) => sum + fils, 0n);
  if (total === 0n) {
    return parts.map(() => 0);
  }
  const whole = filsOf(amount);
  const shares = parts.map(({ id }, index) => ({ id, fils: (values[index] * whole) / total, lost: (values[index] * whole) % total }));
  const left = Number(whole - shares.reduce((sum, { fils }) => sum + fils, 0n));
  for (const share of [...shares].sort(byLoss).slice(0, left)) {
    share.fils += 1n;
  }
  return shares.map(({ fils }) => Number(fils) / FILS_IN_DINAR);
}

// With + in front of what is above zero. e.g. 5 → '+5', -3 → '-3', 0 → '0'
export const signedText = (amount) => (amount > 0 ? '+' : '') + amountText(amount);

// ──────────────────────────────────────────────────────────────────────
//  2. DAYS AND HOURS
// ──────────────────────────────────────────────────────────────────────
// Every day and hour is by the clock of the factory, like private.today() of the database: a phone set to another country's time shows and
// saves the same ones. Never getDate() or getHours(), which go by the phone.
export const TIME_ZONE = 'Asia/Amman';
const FACTORY_CLOCK = new Intl.DateTimeFormat('en', {
  timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
});
const MS_PER_HOUR = 60 * 60 * 1000;

// How far the factory's clock is ahead of UTC in this hour, in ms. Each hour is asked about once: a year of the activity log has
// tens of thousands of moments, and reading the clock for each of them would make a phone wait for seconds.
const aheadIn = new Map();
function msAhead(hourStart) {
  if (!aheadIn.has(hourStart)) {
    const clock = Object.fromEntries(FACTORY_CLOCK.formatToParts(hourStart).map(({ type, value }) => [type, Number(value)]));
    aheadIn.set(hourStart, Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute) - hourStart);
  }
  return aheadIn.get(hourStart);
}

// A moment (a Date, or a text of the database) → a Date whose UTC day and hour are those of the factory's clock
function atFactory(moment) {
  const ms = new Date(moment).getTime();
  return new Date(ms + msAhead(Math.floor(ms / MS_PER_HOUR) * MS_PER_HOUR));
}

const dayOf = (utcDate) => utcDate.toISOString().slice(0, 'YYYY-MM-DD'.length);

// The day of a moment, as the database writes it. e.g. '2026-12-22'
export const dayText = (moment) => dayOf(atFactory(moment));
export const todayText = () => dayText(new Date());
// e.g. '2026-12-31' and 1 → '2027-01-01', '2026-12-22' and -6 → '2026-12-16'
export function daysLater(day, count) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return dayOf(date);
}
export const yesterdayText = () => daysLater(todayText(), -1);

const twoDigits = (number) => String(number).padStart(2, '0');

// A moment, or a day → «الثلاثاء». One formatter for all: each card of a long list writes a day, and toLocaleDateString() makes a new one each time.
const WEEKDAY = new Intl.DateTimeFormat('ar', { weekday: 'long', timeZone: TIME_ZONE });
export const weekdayText = (moment) => WEEKDAY.format(new Date(moment));
// A moment → «09:15 ص» or «09:15 م»: every time in the program reads so (owner's rule).
export function clockText(moment) {
  const at = atFactory(moment);
  const hour = at.getUTCHours();
  return `${twoDigits(hour % 12 || 12)}:${twoDigits(at.getUTCMinutes())} ${hour < 12 ? 'ص' : 'م'}`;   // hour 0 → 12 ص, hour 13 → 01 م
}
// The hour for the name of a file, where a colon is not allowed. e.g. '9.05', '21.40'
export function fileHour(moment) {
  const at = atFactory(moment);
  return `${at.getUTCHours()}.${twoDigits(at.getUTCMinutes())}`;
}
// A moment → its day and hour. e.g. «2026-12-22 09:15 ص»
export const momentText = (moment) => `${dayText(moment)} ${clockText(moment)}`;

// ──────────────────────────────────────────────────────────────────────
//  3. SEARCHING AND SORTING
// ──────────────────────────────────────────────────────────────────────
// What makes no other letter of the one that it stands with: the marks over and under an Arabic letter, of its vowels and of the Quran, the line that
// stretches a word, what chooses the look of a sign (FE00 to FE0F), and the dot that is left of the Turkish «İ» when it is made small (0307)
const NOT_READ = /[\u0307\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u0898-\u089F\u08CA-\u08FF\uFE00-\uFE0F]/g;

// Two names with one key read the same, and are the same name. The database has the same rule, private.name_key: one list holds both to it
// (app/tests/same-names.test.js). e.g. 'أحمد' and 'احمد' → the same key
// ! NFKC first: a hamza that is a letter of its own joins its letter before the marks go, else 'مؤمن' would become 'مومن'. It makes the usual letters
//   of those that are copied out of a PDF, too. The spaces last: a mark may stand alone between two of them.
// ! The Persian yeh and kaf come from the keyboards that write the Persian digits.
export function nameKey(text) {
  const read = withoutMarks(text.normalize('NFKC').toLowerCase()).replace(NOT_READ, '').replace(/\s+/g, ' ').trim();
  return latinDigits(read).replace(/[أإآٱ]/g, 'ا').replace(/[ىی]/g, 'ي').replaceAll('ک', 'ك').replaceAll('ة', 'ه');
}

let sought = { typed: '', key: '' };   // what was searched for last

// Is the typed text inside any of these? An empty search finds everything.
// ! A list asks this for each of its thousands of rows, with the same typed text for all of them: its key is made once.
export function isFound(typed, ...texts) {
  if (typed !== sought.typed) {
    sought = { typed, key: nameKey(typed) };
  }
  return sought.key === '' || texts.some((text) => nameKey(text).includes(sought.key));
}

// Which of two texts comes first: just as localeCompare() with the same language and rule says, but by one comparer that is made once.
// ! localeCompare() makes a new one for every two texts, Safari as soon as a language is named and Chrome when a rule is given, and sorting
//   thousands of items or customers compares tens of thousands of pairs.
export const compareNames = new Intl.Collator('ar').compare;
// The numbers inside them count as numbers. e.g. PRD-10000 after PRD-9999, which sorting by letters would turn around
export const compareNumbers = new Intl.Collator('en', { numeric: true }).compare;

export const byName = (first, second) => compareNames(first.name, second.name);
export const byNumber = (first, second) => compareNumbers(first.number, second.number);   // papers

// Working ones first, stopped ones last; by name in each.
export function stoppedLast(records) {
  const working = records.filter((record) => record.stopped_at === null).sort(byName);
  const stopped = records.filter((record) => record.stopped_at !== null).sort(byName);
  return [...working, ...stopped];
}

// ──────────────────────────────────────────────────────────────────────
//  4. CHECKING A BOX
// ──────────────────────────────────────────────────────────────────────
// Each returns the value to save, or throws an ActionError that the form shows.
export function readName(text, emptyMessage) {
  const name = cleanText(text);
  if (name === '') {
    throw new ActionError(emptyMessage);
  }
  return name;
}

// e.g. '1,500' → 1500, '٢٫٥' → 2.5, '' → null. inBox: how this box reads its text, balanceOrNull for one that takes a balance
export function readAmount(text, label, inBox = amountOrNull) {
  const typed = withoutThousands(latinDigits(text).trim());
  if (typed === '') {
    return null;
  }
  const amount = inBox(typed);
  if (amount !== null) {
    return amount;
  }
  if (/^\d+[,،]\d+$/.test(typed)) {
    throw new ActionError(`${label}: اكتب الكسر بنقطة، مثلاً 1.5.`);
  }
  if (/^\d*\.\d{4,}$/.test(typed)) {
    throw new ActionError(`${label}: 3 أرقام بعد النقطة على الأكثر، مثلاً 1.250.`);
  }
  if (/^\d{10,}(\.\d*)?$/.test(typed)) {
    throw new ActionError(`${label}: الرقم أكبر من المسموح.`);
  }
  throw new ActionError(`${label}: أدخل رقماً فقط، مثلاً 250.`);
}

const PHONE_MIN_DIGITS = 7;
const PHONE_MAX_DIGITS = 15;

// Digits, spaces and dashes, with an optional + in front. '' is allowed.
export function readPhone(text) {
  const phone = cleanText(latinDigits(text));
  if (phone === '') {
    return '';
  }
  const digitCount = phone.replace(/\D/g, '').length;
  const isPhone = /^\+?[\d\s-]+$/.test(phone) && digitCount >= PHONE_MIN_DIGITS && digitCount <= PHONE_MAX_DIGITS;
  if (!isPhone) {
    throw new ActionError('رقم الهاتف غير صحيح. مثال: 0791234567');
  }
  return phone;
}

export const PIN_MIN_DIGITS = 6;

export function readPin(text) {
  const pin = latinDigits(text).trim();
  if (!/^\d+$/.test(pin) || pin.length < PIN_MIN_DIGITS) {
    throw new ActionError(`الرقم السري أرقام فقط، ${PIN_MIN_DIGITS} أرقام على الأقل.`);
  }
  return pin;
}

// A new PIN typed twice.
export function readNewPin(text, repeatedText) {
  const pin = readPin(text);
  if (pin !== latinDigits(repeatedText).trim()) {
    throw new ActionError('الرقم السري وتأكيده غير متطابقين.');
  }
  return pin;
}

// ════════════════════════════ END OF FILE ════════════════════════════
