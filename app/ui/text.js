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

// Without the invisible marks that a phone's keyboard or a copied text brings
export const withoutMarks = (text) => text.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');

// Without those, and with single spaces.
export const cleanText = (text) => withoutMarks(text).replace(/\s+/g, ' ').trim();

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

// e.g. 1500.5 → '1,500.5'. JavaScript has a −0 (0 taken away from nothing) and would write it «-0»
// ! An amount that is not known (null) must never read as 0. One formatter for all: a report writes ten thousand amounts.
const IN_ENGLISH = new Intl.NumberFormat('en', { maximumFractionDigits: AMOUNT_DECIMALS });
export function amountText(amount) {
  if (typeof amount !== 'number') {
    throw new TypeError(`not an amount: ${amount}`);
  }
  return IN_ENGLISH.format(amount === 0 ? 0 : amount);
}

// To the fils, so 3 × 1.35 is 4.05 and not 4.050000000000001
const FILS_IN_DINAR = 1000;
export const roundAmount = (amount) => Math.round(amount * FILS_IN_DINAR) / FILS_IN_DINAR;

// An amount, to the fils, or null when it is no number (yet). ! Never made to fit: 0.5005 would be 0.500 here and 0.501 in the database.
// e.g. '1,500' → 1500, '٢٫٥' → 2.5, '.5' → 0.5, '' or '1,5' or '1.2345' → null
const AMOUNT = /^(?=.*\d)\d{0,9}(\.\d{0,3})?$/;
export function amountOrNull(text) {
  const typed = withoutThousands(latinDigits(text).trim());
  return AMOUNT.test(typed) ? Number(typed) : null;
}
// The same while he is typing: what is no number yet counts as nothing. e.g. '1,200' → 1200, '5x' → 0
export const typedAmount = (text) => amountOrNull(text) ?? 0;
export const sumOf = (rows, amountIn) => roundAmount(rows.reduce((sum, row) => sum + amountIn(row), 0));

// A BigInt, because an amount × a big one is longer than a usual number holds exactly.
const filsOf = (amount) => BigInt(Math.round(amount * FILS_IN_DINAR));

// An amount spread over parts by their values, in whole fils: what a share has under a fils is cut off, and the fils that are left go one
// each to the parts that lost the most. So no share is below zero or more than its part, and together they are the amount. Parts worth nothing get 0.
// amount: not below zero. e.g. 90 over 60 and 40 → 54 and 36 · 0.002 over four parts of 1 → 0.001, 0.001, 0 and 0
export function spreadAmount(amount, values) {
  const parts = values.map(filsOf);
  const total = parts.reduce((sum, fils) => sum + fils, 0n);
  if (total === 0n) {
    return values.map(() => 0);
  }
  const whole = filsOf(amount);
  const shares = parts.map((part) => ({ fils: (part * whole) / total, lost: (part * whole) % total }));
  const left = Number(whole - shares.reduce((sum, { fils }) => sum + fils, 0n));
  const lostMost = [...shares].sort((first, second) => Number(second.lost - first.lost)).slice(0, left);
  for (const share of lostMost) {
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

// A moment, or a day → «الثلاثاء»
export const weekdayText = (moment) => new Date(moment).toLocaleDateString('ar', { weekday: 'long', timeZone: TIME_ZONE });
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

// How long from one moment to another. e.g. 75 minutes → '1:15 ساعة', 40 minutes → '40 دقيقة'
export function durationText(from, to) {
  const MS_PER_MINUTE = 60 * 1000;
  const minutes = Math.max(1, Math.round((new Date(to) - new Date(from)) / MS_PER_MINUTE));
  return minutes < 60 ? `${minutes} دقيقة` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')} ساعة`;
}

// ──────────────────────────────────────────────────────────────────────
//  3. SEARCHING AND SORTING
// ──────────────────────────────────────────────────────────────────────
// Two names with one key are the same name. The database has the same rule: private.name_key.
// e.g. 'أحمد' and 'احمد' → the same key
export function nameKey(text) {
  return latinDigits(cleanText(text)).toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replaceAll('ى', 'ي').replaceAll('ة', 'ه');
}

// Is the typed text inside any of these? An empty search finds everything.
export function isFound(typed, ...texts) {
  const key = nameKey(typed);
  return texts.some((text) => nameKey(text).includes(key));
}

export function byName(first, second) {
  return first.name.localeCompare(second.name, 'ar');
}

// Papers by the number inside their number. e.g. PRD-10000 after PRD-9999, which sorting by letters would turn around
export function byNumber(first, second) {
  return first.number.localeCompare(second.number, 'en', { numeric: true });
}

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

// e.g. '1,500' → 1500, '٢٫٥' → 2.5, '' → null
export function readAmount(text, label) {
  const typed = withoutThousands(latinDigits(text).trim());
  if (typed === '') {
    return null;
  }
  const amount = amountOrNull(typed);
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
