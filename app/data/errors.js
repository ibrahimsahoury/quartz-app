// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/errors.js — what the employee reads when something failed, and whether it may be saved all the same.
//  Every failure of the connection is an ActionError whose message can be shown to him as it is.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WORDS AND CODES
//    2. THE ERROR OF A SCREEN
//    3. WHAT CAME BACK
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. WORDS AND CODES
// ──────────────────────────────────────────────────────────────────────
const NO_ANSWER_TEXT = 'الخادم لا يجيب الآن. حاول مرة أخرى بعد قليل.';
const UNKNOWN_TEXT   = 'حدث خطأ غير متوقع ولم يُحفظ شيء. حاول مرة أخرى.';
const BUG_TEXT       = 'حدث خطأ غير متوقع. حاول مرة أخرى.';
export const NO_INTERNET_TEXT = 'لا يوجد اتصال بالإنترنت. حاول مرة أخرى.';
export const TOO_OLD_TEXT     = 'لا يوجد اتصال بالإنترنت، والأرقام التي على هاتفك قديمة. حاول مرة أخرى حين يعود الاتصال.';
export const CHANGED_TEXT     = 'تغيّر من جهاز آخر. راجعه من جديد.';
export const GONE_TEXT        = 'حُذف من جهاز آخر.';

// PostgreSQL's error codes that a screen may want to explain in its own words
export const REASONS = {
  23505: { reason: 'duplicate',   text: 'هذا الاسم أو الرقم مستعمل من قبل.' },
  23503: { reason: 'in_use',      text: 'لا يمكن حذفه لأنه مستعمل.' },
  42501: { reason: 'not_allowed', text: 'ليست لديك صلاحية لهذا الإجراء.' },
  25006: { reason: 'looking',     text: 'هذه السنة مغلقة، وهي للاطلاع فقط.' },
  '40P01': { reason: 'at_once',   text: 'حفظ جهاز آخر على الورقة نفسها في اللحظة نفسها. حاول مرة أخرى.' },
  22003: { reason: 'too_large',   text: 'المجموع أكبر مما يتّسع له البرنامج. راجع الكميات والأسعار.' },
};
// The other side of 23503: what he saves points at something that another phone deleted meanwhile, e.g. a customer's governorate
const CHOSEN_GONE = { reason: 'chosen_gone', text: 'شيء مما اخترته حُذف من جهاز آخر. أغلق النافذة ثم افتحها واختر من جديد.' };
const isChosenGone = (error) => error.code === '23503' && error.message.startsWith('insert or update');
// The database's own codes, for: this was saved before with something else in it (supabase/migrations/…4500_returns_as_seen.sql, section 4),
// and: his session was closed (…6700_closed_sessions.sql)
export const SAVED_BEFORE = 'QZ001';
export const SENT_OUT     = 'PT401';
// The same change came before, and was done: its answer got lost (…1700_done_once.sql). done-once.js takes it for a yes.
export const DONE_BEFORE  = 'QZ002';
const OWN_CODES = [SAVED_BEFORE, SENT_OUT, DONE_BEFORE];
// Another one like it was saved before and its answer got lost: he looks at that one first (unanswered.js).
export const EARLIER_SAVED = 'earlier_saved';

// ──────────────────────────────────────────────────────────────────────
//  2. THE ERROR OF A SCREEN
// ──────────────────────────────────────────────────────────────────────
export class ActionError extends Error {
  // isOffline: the answer never arrived, so it is not known whether the action was saved. Send it again as it was.
  // reason: 'duplicate', 'in_use', 'chosen_gone', 'not_allowed', 'looking', 'at_once', 'too_large', SAVED_BEFORE, SENT_OUT, EARLIER_SAVED, NOT_KEPT
  // (phone-store.js) or ''
  constructor(message, isOffline = false, reason = '') {
    super(message);
    this.isOffline = isOffline;
    this.reason = reason;
  }
}

// What failed, told with show(text). Anything but an ActionError is a mistake in the program: he reads that it did not work, and it is
// thrown on, so it stays visible among the browser's errors.
export function tellFailure(error, show) {
  const isBug = !(error instanceof ActionError);
  show(isBug ? BUG_TEXT : error.message);
  if (isBug) {
    throw error;
  }
}

// ──────────────────────────────────────────────────────────────────────
//  3. WHAT CAME BACK
// ──────────────────────────────────────────────────────────────────────
// Supabase's gate answers so when the server behind it does not: 502 to 504, and 520 to 526
const isNoAnswer = (status) => (status >= 502 && status <= 504) || (status >= 520 && status <= 526);

// The refusals are written in Arabic, for the employee. Anything else is technical and is not shown: he reads unknownText.
export function readableError(error, status, unknownText = BUG_TEXT) {
  const isOffline = status === 0 || error.name === 'FunctionsFetchError' || error.name === 'StorageUnknownError';
  if (isOffline) {
    return new ActionError(NO_INTERNET_TEXT, true);
  }
  if (isNoAnswer(status)) {
    return new ActionError(NO_ANSWER_TEXT, true);
  }
  const isWrittenForPeople = /[\u0600-\u06FF]/.test(error.message);
  if (isWrittenForPeople) {
    return new ActionError(error.message, false, OWN_CODES.includes(error.code) ? error.code : '');
  }
  const known = isChosenGone(error) ? CHOSEN_GONE : REASONS[error.code];
  if (known !== undefined) {
    return new ActionError(known.text, false, known.reason);
  }
  console.error(error);
  return new ActionError(unknownText);
}

// The database signs everything that it refuses with a code of five letters and digits, or PGRST and a number. e.g. 'P0001', '23505', 'PGRST301'
// Not one of these: a page or a few words of something on the way (a gate's own code is e.g. the number 500), and the two codes of a server that
// stopped in the middle of the work, 57P… and 40003.
const DATABASE_CODE = /^(?:[0-9A-Z]{5}|PGRST[0-9]{3})$/;
const STOPPED_CODE  = /^(?:57P..|40003)$/;
const isRefusedByDatabase = ({ code }) => typeof code === 'string' && DATABASE_CODE.test(code) && !STOPPED_CODE.test(code);

// The same, for what the database was asked. ! Only its own refusal proves that nothing was saved. After any other error what he sent may be
// saved, so it is sent again as it was.
export function databaseError(error, status) {
  if (status !== 0 && !isRefusedByDatabase(error)) {
    console.error(error);
    return new ActionError(NO_ANSWER_TEXT, true);
  }
  return readableError(error, status, UNKNOWN_TEXT);
}

// ════════════════════════════ END OF FILE ════════════════════════════
