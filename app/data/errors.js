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
const UNKNOWN_TEXT   = 'حدث خطأ غير متوقع ولم يُحفظ شيء. حاول مرة أخرى.';   // of a save only (ofReading)
const BUG_TEXT       = 'حدث خطأ غير متوقع. حاول مرة أخرى.';
const SLOW_TEXT      = 'تأخّرت القراءة من الخادم. حاول مرة أخرى.';
export const NO_INTERNET_TEXT = 'لا يوجد اتصال بالإنترنت. حاول مرة أخرى.';
export const TOO_OLD_TEXT     = 'لا يوجد اتصال بالإنترنت، والأرقام التي على هاتفك قديمة. حاول مرة أخرى حين يعود الاتصال.';
export const CHANGED_TEXT     = 'تغيّر من جهاز آخر. راجعه من جديد.';
export const GONE_TEXT        = 'حُذف من جهاز آخر.';

// What went wrong at the server, when that says nothing about him or the data (troubleOf)
const TOO_SLOW   = 'too_slow';     // the database gave it up (OUT_OF_TIME)
const IN_TROUBLE = 'in_trouble';   // the server broke off in the middle of it
const UNCLEAR    = 'unclear';      // anything else that is technical, e.g. a question that the database does not know

// PostgreSQL's error codes that a screen may want to explain in its own words. trouble: what it is for a reading, which saves on no paper
export const REASONS = {
  23505: { reason: 'duplicate',   text: 'هذا الاسم أو الرقم مستعمل من قبل.' },
  23503: { reason: 'in_use',      text: 'لا يمكن حذفه لأنه مستعمل.' },
  42501: { reason: 'not_allowed', text: 'ليست لديك صلاحية لهذا الإجراء.' },
  25006: { reason: 'looking',     text: 'هذه السنة مغلقة، وهي للاطلاع فقط.' },
  '40P01': { reason: 'at_once',   text: 'حفظ جهاز آخر على الورقة نفسها في اللحظة نفسها. حاول مرة أخرى.', trouble: IN_TROUBLE },
  22003: { reason: 'too_large',   text: 'الرقم أكبر مما يتّسع له البرنامج. راجع الأرقام المُدخلة.' },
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
// What he saves comes from a page of before a restore or a clearing (…2600_before_any_restore.sql): its sentence is shown as the database wrote it.
export const BEFORE_RESTORE = 'QZ003';
// The same sentence, for where the program knows it without that refusal: a delivery that was saved before the restore (delivery-outbox.js)
export const BEFORE_RESTORE_TEXT = 'استُرجعت نسخة احتياطية أو مُسحت البيانات بعد فتح هذه الصفحة. أغلق النافذة إن كانت مفتوحة، ثم راجع الصفحة وأعد العمل.';
const OWN_CODES = [SAVED_BEFORE, SENT_OUT, DONE_BEFORE, BEFORE_RESTORE];
// The codes under which the database's functions refuse in words for him (refusal-words.test.js reads every `raise` in supabase/migrations).
// Nobody else fails with the first ones: P0001 is a `raise exception` that names no code. ! PostgreSQL itself fails with the shared ones too.
const CODES_OF_WORDS = ['P0001', ...OWN_CODES];
const SHARED_CODES   = ['42501', '22023', 'P0002'];
// The database gave it up, because it took longer than it gives anything (statement_timeout). Nothing of it was saved.
const OUT_OF_TIME = '57014';
// Another one like it was saved before and its answer got lost: he looks at that one first (unanswered.js).
export const EARLIER_SAVED = 'earlier_saved';
// Others save all the time, so nobody can tell whether the answers belong together (memory.js). It passes, like an internet that is gone.
export const CHANGING = 'changing';
// He went on to something else while what he had pressed was still being read: it ends there, and nobody is told (whileWanted below).
export const LEFT = 'left';
// A server function broke down, maybe after it did what it was asked (functionError below).
export const BROKE_DOWN = 'broke_down';
// Another employee signed in from another window of this phone, and this window is still of the one before (session.js): nothing is sent under the
// other one's name. ! No refusal of the server, nor an answer that never came: an earlier try of the same thing may have been saved.
export const OTHER_IN = 'other_in';
const OTHER_IN_TEXT = 'سُجّل الدخول باسم موظف آخر من نافذة أخرى على هذا الجهاز، فلم يتم الإجراء.';

// ──────────────────────────────────────────────────────────────────────
//  2. THE ERROR OF A SCREEN
// ──────────────────────────────────────────────────────────────────────
export class ActionError extends Error {
  // isOffline: the answer never arrived, so it is not known whether the action was saved. Send it again as it was.
  // reason: 'duplicate', 'in_use', 'chosen_gone', 'not_allowed', 'looking', 'at_once', 'too_large', SAVED_BEFORE, SENT_OUT, EARLIER_SAVED, CHANGING,
  // LEFT, BROKE_DOWN, OTHER_IN, NOT_KEPT (phone-store.js) or ''
  // isRefusal: the server itself said no, so nothing was saved: the database (databaseRefusal), or Storage to a photo (photoError). ! Only this
  // lets a sending be forgotten (unanswered.js, done-once.js) and a delivery be shown as refused (delivery-outbox.js): an error that is neither
  // this nor offline, e.g. a mistake in the program or a photo that Storage could not take now, proves nothing.
  // trouble: TOO_SLOW, IN_TROUBLE, UNCLEAR, or '' when the server said something about him or the data
  constructor(message, isOffline = false, reason = '', isRefusal = false, trouble = '') {
    super(message);
    this.isOffline = isOffline;
    this.reason = reason;
    this.isRefusal = isRefusal;
    this.trouble = trouble;
  }
}

// What the database itself refused, as he reads it
export const databaseRefusal = (message, reason = '', trouble = '') => new ActionError(message, false, reason, true, trouble);

// The failure of a question that only reads. ! There was nothing to save, so whatever went wrong at the server is told without a word of saving.
const TEXTS_OF_READING = { [TOO_SLOW]: SLOW_TEXT, [IN_TROUBLE]: BUG_TEXT, [UNCLEAR]: BUG_TEXT };
export const ofReading = (error) =>
  (error.trouble in TEXTS_OF_READING ? new ActionError(TEXTS_OF_READING[error.trouble], false, '', error.isRefusal, error.trouble) : error);

export const otherIn = () => new ActionError(OTHER_IN_TEXT, false, OTHER_IN);

export const stillChanging = () => new ActionError('تتغيّر البيانات الآن أثناء قراءتها. حاول مرة أخرى بعد قليل.', false, CHANGING);

// Does the failure of a reading say only that the server can't tell NOW? No answer came, others save all the time, it was too slow, or it is in
// trouble. It will tell later, so what was read before stays on the screen (ui/pages.js). ! Any other one says something about him or the data.
export const canNotTellNow = ({ isOffline, reason, trouble }) =>
  isOffline === true || reason === CHANGING || [TOO_SLOW, IN_TROUBLE].includes(trouble);

// What he reads in place of a save when an earlier one like it stands saved and its answer never came: he looks at that one first, and
// only his next press saves this one. names: how he reads what was saved, e.g. ['طلب المبيعات رقم 12']
export const earlierSaved = (names) => new ActionError(
  `محاولتك السابقة حُفظت ولم يصلك ردها: ${names.join('، ')}. راجعها أولاً، وإن كانت هذه غيرها فاحفظ مرة ثانية.`, false, EARLIER_SAVED);

// What failed, told with show(text). Anything but an ActionError is a mistake in the program: he reads that it did not work, and it is
// thrown on, so it stays visible among the browser's errors.
export function tellFailure(error, show) {
  if (error.reason === LEFT) {
    return;
  }
  const isBug = !(error instanceof ActionError);
  show(isBug ? BUG_TEXT : error.message);
  if (isBug) {
    throw error;
  }
}

// What he pressed ends without a word when it is for nobody any more: neither what was read nor what failed comes up over something else.
// isWanted(): is it still wanted? It is asked when the answer is there. → what read() gave
export async function whileWanted(isWanted, read) {
  try {
    const result = await read();
    if (isWanted()) {
      return result;
    }
  } catch (error) {
    if (isWanted() || !(error instanceof ActionError)) {
      throw error;
    }
  }
  throw new ActionError('', false, LEFT);
}

// For what goes with something that works once: a code, an approval, his old PIN. Pressed again it is refused, also when the first press was done and
// only its answer did not come. asked: the answer on its way · more: what he reads after a failure that does not tell whether it was done: that it may
// be, and where he sees it. → what `asked` gave
export async function tellingMayBeDone(asked, more) {
  try {
    return await asked;
  } catch (error) {
    const mayBeDone = error.isOffline || error.reason === BROKE_DOWN;
    throw mayBeDone ? new ActionError(`${error.message} ${more}`, error.isOffline, error.reason) : error;
  }
}

// Does this failure say that what he sees may be old? The server refused what he saved, or an earlier try of his stands saved.
// ! Nothing else does: no answer came, Storage could not take a photo of it now, the program made a mistake.
export const tellsOfNews = (error) => error.isRefusal === true || error.reason === EARLIER_SAVED;

// The server refused what he saved, so he goes on with what is true now: readAnew() reads that. → what it gave, or undefined when nothing was read.
// ! He reads the refusal itself also when the new numbers don't come: the older ones stay before him then, and the database refuses them again.
export async function readAfterRefusal(refusal, readAnew) {
  if (!tellsOfNews(refusal)) {
    return undefined;
  }
  try {
    return await readAnew();
  } catch (error) {
    if (!(error instanceof ActionError)) {
      throw error;
    }
    return undefined;
  }
}

// ──────────────────────────────────────────────────────────────────────
//  3. WHAT CAME BACK
// ──────────────────────────────────────────────────────────────────────
// Supabase's gate answers so when the server behind it does not: 502 to 504, and 520 to 526
const isNoAnswer = (status) => (status >= 502 && status <= 504) || (status >= 520 && status <= 526);

// The database and the server functions speak in JSON objects, also when they refuse. What lies on the way may send anything: a word, a number, a list.
export const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

// What came is no answer of theirs, so nobody knows whether it was done. came: it, for whoever looks among the browser's errors
export function noAnswer(came) {
  console.error('No answer of the server:', came);
  return new ActionError(NO_ANSWER_TEXT, true);
}

// The phone's own session refused its token to this request, so it never left (session.js). Supabase's library hands that on in a wrapping of its
// own: the words stand in its message, or in the `context` of a question to a server function.
const isOfOtherIn = (error) => [error, error.context].some((one) => String(one?.message).includes(OTHER_IN_TEXT));

const BREAKDOWN = 500;   // the statuses from it on

// error: a technical one, in no words for him. ! Storage tells its reason by the number in its answer's body (statusCode), under a status of 400 too:
// e.g. 544, its database was too slow for it.
function troubleOf({ code, statusCode }, status) {
  if (code === OUT_OF_TIME) {
    return TOO_SLOW;
  }
  return status >= BREAKDOWN || Number(statusCode) >= BREAKDOWN ? IN_TROUBLE : UNCLEAR;
}

// Did a function of the database write this for the employee? Its code says so, and that it is written in Arabic. ! An Arabic letter alone proves
// nothing: a technical failure may hold the name of a person, a file or a column, or a number as he typed it, e.g. invalid input syntax for type
// numeric: "٣". Nor does the status speak against it: the gate answers 500 to every P0002.
// Under a shared code PostgreSQL's own sentence begins in English, whatever name stands in it, and none of the functions' does.
export function isWrittenForPeople({ code, message }) {
  if (SHARED_CODES.includes(code)) {
    return /^[\u0600-\u06FF]/.test(message);
  }
  return CODES_OF_WORDS.includes(code) && /[\u0600-\u06FF]/.test(message);
}

// What is not written for him is technical and is not shown: he reads unknownText, or the program's own words for its code.
export function readableError(error, status, unknownText = BUG_TEXT) {
  if (isOfOtherIn(error)) {
    return otherIn();
  }
  const isOffline = status === 0 || error.name === 'FunctionsFetchError' || error.name === 'StorageUnknownError';
  if (isOffline) {
    return new ActionError(NO_INTERNET_TEXT, true);
  }
  if (isNoAnswer(status)) {
    return new ActionError(NO_ANSWER_TEXT, true);
  }
  if (isWrittenForPeople(error)) {
    return new ActionError(error.message, false, OWN_CODES.includes(error.code) ? error.code : '');
  }
  const known = isChosenGone(error) ? CHOSEN_GONE : REASONS[error.code];
  if (known !== undefined) {
    return new ActionError(known.text, false, known.reason, false, known.trouble);
  }
  console.error(error);
  return new ActionError(unknownText, false, '', false, troubleOf(error, status));
}

// The failure of a server function (supabase/functions). It answers 400 to a question that it can't read, before it does anything.
// ! 500 says that it broke down, and not whether that was after it had done what it was asked.
export function functionError(error) {
  const status = error.context?.status ?? 0;   // without a status nothing whole arrived: it was cut on its way
  const told = readableError(error, status);
  return status >= BREAKDOWN && !told.isOffline ? new ActionError(told.message, false, BROKE_DOWN) : told;
}

// The database's gate (PostgREST) writes every refusal with these four parts, also the empty ones. Something on the way writes its own words.
const REFUSAL_PARTS = ['code', 'message', 'details', 'hint'];
// The first two letters of the database's codes tell the kind of refusal (PostgreSQL's appendix A; QZ and PT are this program's own), and each
// kind here undoes the whole work. ! Any other kind proves nothing: 08 is a connection that was cut, maybe after the work was done.
const REFUSAL_KINDS = ['0A', '21', '22', '23', '25', '26', '28', '2B', '2D', '2F', '34', '38', '39', '3B', '3D', '3F', '40', '42', '44', '53', '54', '55', '57',
  '58', 'F0', 'HV', 'P0', 'QZ', 'PT', 'XX'];
const GATE_CODE    = /^PGRST[0-9]{3}$/;         // the gate itself refused, e.g. a name that the database doesn't know
const STOPPED_CODE = /^(?:57P..|40003)$/;       // the database stopped in the middle of the work

// error: whatever came as the body of a failure, so nothing may be looked for in it before it is known to be an object
function isRefusedByDatabase(error) {
  if (!isObject(error) || !REFUSAL_PARTS.every((part) => part in error) || typeof error.message !== 'string') {
    return false;
  }
  const code = String(error.code);
  const isKnownKind = code.length === 5 && REFUSAL_KINDS.includes(code.slice(0, 2)) && !STOPPED_CODE.test(code);
  return isKnownKind || GATE_CODE.test(code);
}

// The same, for what the database was asked. ! Only its own refusal proves that nothing was saved. After any other error what he sent may be
// saved, so it is sent again as it was.
export function databaseError(error, status) {
  if (status !== 0 && !isRefusedByDatabase(error)) {
    return noAnswer(error);
  }
  const told = readableError(error, status, UNKNOWN_TEXT);
  const isNotItsWord = told.isOffline || told.reason === OTHER_IN;
  return isNotItsWord ? told : databaseRefusal(told.message, told.reason, told.trouble);
}

// What Storage itself says no to, by the number in its answer's body (the answer's own status does not tell its reasons apart): a name or a kind that
// it does not take, not allowed, no such place, too large. It would say the same the next time.
const STORAGE_REFUSALS = ['400', '403', '404', '413', '415', '422'];
// Its answer itself has the status 400 then. ! When the body has no number the library puts the answer's own status in its place: a 403 or a 404 of the
// answer is the word of something on the way, and says nothing about the photo. Too large (413) is too large whoever says it.
const STATUSES_OF_ITS_NO = [400, 413];

// The same, for a photo that did not reach Storage. ! After any other failure (500, too many at once) the same photo may go in a minute later.
export function photoError(error) {
  const told = readableError(error, error.status ?? 0);   // without a status nothing whole arrived: it was cut on its way
  const isItsNo = !told.isOffline && STATUSES_OF_ITS_NO.includes(error.status) && STORAGE_REFUSALS.includes(String(error.statusCode));
  return isItsNo ? databaseRefusal(told.message, told.reason) : told;
}

const FIRST_FAILURE = 300;   // the statuses below it say yes

// One answer of the database, as Supabase's library hands it on: { data, error, status }. → its data; a failure is thrown.
// ! The library hands on the body of a failure as the error, and one of null, false, 0 or '' reads as no error at all: there only the status tells.
export function readAnswer({ data, error, status }) {
  if (error || status >= FIRST_FAILURE) {
    throw databaseError(error, status);
  }
  return data;
}

// The same, where the database always has something to say: an answer with nothing in it was cut on its way.
export function readSomething(answer) {
  const data = readAnswer(answer);
  if (data === null) {
    throw new ActionError(NO_INTERNET_TEXT, true);
  }
  return data;
}

// ════════════════════════════ END OF FILE ════════════════════════════
