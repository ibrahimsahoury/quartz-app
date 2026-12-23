// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/connection.js — the app's one door to the database: signing in, reading rows, running actions.
//
//  The screens never talk to Supabase themselves. They get a `connection` made here:
//    connection.logIn(username, pin, iconLook) · letPhoneIn(username, pin, code) · logOut() · createOwner(…) · askNewPin(…) · newPinState(…) · chooseNewPin(…)
//    connection.numberToSign() · logInWithPasskey(signed): with the face or the finger (passkey.js) · checkMyPin(pin) · changeMyPin(old, new)
//    connection.hasOwner() · isProgramStopped(): did the owner stop it for everybody? · sendEmailCode(…) · saveEmail(…) · recover(…): his email
//    connection.offerLook(): a name and a picture for the app on a new phone (look.js)
//    connection.isSignedIn() · readAccount(): who is signed in · readRows(source, options) · readRowsOf(source, column, ids, options)
//    connection.readYear() · inYear(id): the same connection for a closed year that he looks at; null is the open one
//    connection.readMoment(): one text for as long as nobody saves anything (memory.js)
//    connection.readProgramFile(path): a file of the program itself, for the login page
//    connection.askAssistant({ task, photo or text, choices }): what is read in a photo or a text
//    connection.readPushKey(): the key that a phone agrees to when it wants notifications (push.js)
//    connection.saveRow(table, row): with the id and the version of the one that he changes · deleteRow(table, { id, version })
//    connection.runAction(name, values) · uploadPhoto(folder, blob) · photoAddresses(paths)
//  Every failure is an ActionError whose message can be shown to the employee as it is.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. ERRORS
//    2. THIS PHONE
//    3. SIGNING IN
//    4. READING
//    5. SAVING
//    6. PHOTOS, FILES OF THE PROGRAM
//    7. PUTTING IT TOGETHER
// ══════════════════════════════════════════════════════════════════════

import { forgetLock, isHisPin, knowsPin, rememberPin } from './screen-lock.js';
import { createUnanswered } from './unanswered.js';

// ──────────────────────────────────────────────────────────────────────
//  1. ERRORS
// ──────────────────────────────────────────────────────────────────────
const NO_INTERNET_TEXT = 'لا يوجد اتصال بالإنترنت. حاول مرة أخرى.';
const NO_ANSWER_TEXT   = 'الخادم لا يجيب الآن. حاول مرة أخرى بعد قليل.';
const UNKNOWN_TEXT     = 'حدث خطأ غير متوقع ولم يُحفظ شيء. حاول مرة أخرى.';
const BUG_TEXT         = 'حدث خطأ غير متوقع. حاول مرة أخرى.';
const CHANGED_TEXT     = 'تغيّر من جهاز آخر. راجعه من جديد.';
const GONE_TEXT        = 'حُذف من جهاز آخر.';

// PostgreSQL's error codes that a screen may want to explain in its own words
const REASONS = {
  23505: { reason: 'duplicate',   text: 'هذا الاسم أو الرقم مستعمل من قبل.' },
  23503: { reason: 'in_use',      text: 'لا يمكن حذفه لأنه مستعمل.' },
  42501: { reason: 'not_allowed', text: 'ليست لديك صلاحية لهذا الإجراء.' },
  25006: { reason: 'looking',     text: 'هذه السنة مغلقة، وهي للاطلاع فقط.' },
  '40P01': { reason: 'at_once',   text: 'حفظ جهاز آخر على الورقة نفسها في اللحظة نفسها. حاول مرة أخرى.' },
};
// The database's own codes, for: this was saved before with something else in it (supabase/migrations/…4500_returns_as_seen.sql, section 4),
// and: his session was closed (…6700_closed_sessions.sql)
export const SAVED_BEFORE = 'QZ001';
export const SENT_OUT     = 'PT401';
const OWN_CODES = [SAVED_BEFORE, SENT_OUT];
// Another one like it was saved before and its answer got lost: he looks at that one first (unanswered.js).
const EARLIER_SAVED = 'earlier_saved';

export class ActionError extends Error {
  // isOffline: the answer never arrived, so it is not known whether the action was saved. Send it again as it was.
  // reason: 'duplicate', 'in_use', 'not_allowed', 'looking', 'at_once', SAVED_BEFORE, SENT_OUT, EARLIER_SAVED, NOT_KEPT (phone-store.js) or ''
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

// Supabase's gate answers so when the server behind it does not: 502 to 504, and 520 to 526
const isNoAnswer = (status) => (status >= 502 && status <= 504) || (status >= 520 && status <= 526);

// The database writes its refusals in Arabic, for the employee. Anything else is technical and is not shown.
function readableError(error, status) {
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
  const known = REASONS[error.code];
  if (known !== undefined) {
    return new ActionError(known.text, false, known.reason);
  }
  console.error(error);
  return new ActionError(UNKNOWN_TEXT);
}

// ──────────────────────────────────────────────────────────────────────
//  2. THIS PHONE
// ──────────────────────────────────────────────────────────────────────
const DEVICE_KEY         = 'quartz.device';
const DEVICE_TOKEN_BYTES = 32;

// The secret that tells this phone from the others. Made once, and kept: losing it means asking for approval again.
function deviceToken(storage) {
  const saved = storage.getItem(DEVICE_KEY);
  if (saved !== null) {
    return saved;
  }
  const bytes = crypto.getRandomValues(new Uint8Array(DEVICE_TOKEN_BYTES));
  const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  storage.setItem(DEVICE_KEY, token);
  return token;
}

// ──────────────────────────────────────────────────────────────────────
//  3. SIGNING IN
// ──────────────────────────────────────────────────────────────────────
// Every request to a server function (supabase/functions): 'login', 'assistant' or 'push'. → its answer
async function askServer(supabase, name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    throw readableError(error, error.context?.status);
  }
  if (data.result === 'refused' && data.message !== undefined) {   // without words it is an answer: the owner refused his request for a new PIN
    throw new ActionError(data.message);
  }
  return data;
}

const askLoginServer = (supabase, body) => askServer(supabase, 'login', body);

// who: { action: 'login', username, pin }, or { action: 'passkey_login', … } with what passkey.js signed
// or { action: 'let_phone_in', username, pin, code }: the owner on a new phone, with the code from his email
// → 'ok', 'wrong', 'locked', 'stopped', 'program_stopped', 'device_waiting', 'device_refused', 'install_again': this icon is not his any more,
//   or 'code_sent': let_phone_in is next, which may answer 'wrong_code' or 'code_locked'; with a passkey also 'expired', or 'unknown' when nobody has this key any more
async function logIn(supabase, session, storage, deviceLabel, who) {
  const answer = await askLoginServer(supabase, { ...who, device_token: deviceToken(storage), device_label: deviceLabel });
  if (answer.result === 'ok') {
    session.keep(answer.session);
    forgetLock(storage);
    if (who.pin !== undefined) {
      await rememberPin(storage, who.pin);
    }
  }
  return answer.result;
}

// A name and a picture for the app of whoever opens the link; this browser gets the same ones when it asks again.
// → { look, heldUntil: from then on it asks again }, or null: employees use all of them
async function offerLook(supabase, storage) {
  const { look, held_until: heldUntil } = await askLoginServer(supabase, { action: 'offer_look', device_token: deviceToken(storage) });
  return look === null ? null : { look: String(look), heldUntil };
}

// Is this the PIN of whoever is signed in? For the locked screen. → 'ok', 'wrong' or 'locked'
// The phone answers by itself; the database is asked about a PIN that the phone doesn't know: he signed in with his finger, or changed it
// on another phone.
async function checkMyPin(supabase, storage, pin) {
  if (await isHisPin(storage, pin)) {
    return 'ok';
  }
  try {
    const answer = await askDatabase(supabase, 'check_my_pin', { typed_pin: pin });
    if (answer === 'ok') {
      await rememberPin(storage, pin);
    }
    return answer;
  } catch (error) {
    if (error.isOffline && knowsPin(storage)) {
      return 'wrong';
    }
    throw error;
  }
}

// Who is signed in, with his permissions. → null when the owner stopped him, or his session was closed
async function readAccount(supabase, session) {
  try {
    return await askDatabase(supabase, 'my_account', {});
  } catch (error) {
    if (session.isKept()) {
      throw error;
    }
    return null;   // Supabase would not renew it, so the question was a stranger's
  }
}

// → 'ok', 'wrong' or 'locked'
async function changeMyPin(supabase, storage, oldPin, newPin) {
  const answer = await askDatabase(supabase, 'change_my_pin', { old_pin: oldPin, new_pin: newPin });
  if (answer === 'ok') {
    await rememberPin(storage, newPin);
  }
  return answer;
}

// ! Closes the session in the database first. Without internet it is still forgotten on this phone.
async function logOut(supabase, session, storage) {
  forgetLock(storage);
  const { error } = await supabase.rpc('log_out');
  if (error) {
    console.error(error);
  }
  await session.end();
}

// ──────────────────────────────────────────────────────────────────────
//  4. READING
// ──────────────────────────────────────────────────────────────────────
// Supabase gives at most this many rows in one answer.
const PAGE_ROWS = 1000;
const MOST_TRIES = 5;
export const CHANGING_TEXT = 'تتغيّر البيانات الآن أثناء قراءتها. حاول مرة أخرى بعد قليل.';

// One answer of Supabase: the rows from this place on.
async function readPage(supabase, source, { columns = '*', orderBy = ['id'], filter = (query) => query }, from) {
  let query = filter(supabase.from(source).select(columns));
  for (const column of orderBy) {
    query = query.order(column);
  }
  const { data, error, status } = await query.range(from, from + PAGE_ROWS - 1);
  if (error) {
    throw readableError(error, status);
  }
  if (data === null) {   // the answer was cut on its way
    throw new ActionError(NO_INTERNET_TEXT, true);
  }
  return data;
}

// As many requests as a list of so many rows needs, some at the same time
const PAGES_AT_ONCE = 3;

async function readPages(supabase, source, options) {
  const rows = [];
  while (true) {
    const places = Array.from({ length: PAGES_AT_ONCE }, (_, index) => rows.length + index * PAGE_ROWS);
    const pages = await Promise.all(places.map((from) => readPage(supabase, source, options, from)));
    rows.push(...pages.flat());
    if (pages.at(-1).length < PAGE_ROWS) {
      return rows;
    }
  }
}

// The same text twice: nobody saved anything between the two (supabase/migrations/…5900_one_moment.sql).
const readMoment = (supabase) => askDatabase(supabase, 'moment_now', {});

// Every row of a table or a view, each once. `orderBy` must end with a column that never repeats.
// e.g. readRows('customers', { columns: 'id, name', orderBy: ['sort_order', 'id'] })
// ! A list that is longer than one answer is read until all its answers are true together: nobody saved anything around them, or they came
// twice alike. e.g. 10 pieces go from one invoice to another while a year is read: they are never on both, nor on neither
async function readRows(supabase, source, options = {}) {
  const firstRows = await readPage(supabase, source, options, 0);
  if (firstRows.length < PAGE_ROWS) {
    return firstRows;
  }
  let moment = await readMoment(supabase);
  let rows = await readPages(supabase, source, options);
  for (let tries = 0; tries < MOST_TRIES; tries += 1) {
    const momentAfter = await readMoment(supabase);
    if (momentAfter === moment) {
      return rows;
    }
    const newerRows = await readPages(supabase, source, options);
    if (JSON.stringify(newerRows) === JSON.stringify(rows)) {
      return rows;
    }
    [moment, rows] = [momentAfter, newerRows];
  }
  throw new ActionError(CHANGING_TEXT);
}

// The ids travel in the address of the request, and an address has a limit.
const IDS_IN_ONE_REQUEST = 100;

// The rows whose `column` is one of these ids. e.g. readRowsOf('invoice_lines_view', 'invoice_id', ids, { columns: 'id, qty' })
async function readRowsOf(supabase, source, column, ids, { filter = (query) => query, ...options } = {}) {
  const requests = [];
  for (let start = 0; start < ids.length; start += IDS_IN_ONE_REQUEST) {
    const someIds = ids.slice(start, start + IDS_IN_ONE_REQUEST);
    requests.push(readRows(supabase, source, { ...options, filter: (query) => filter(query.in(column, someIds)) }));
  }
  return (await Promise.all(requests)).flat();
}

// ──────────────────────────────────────────────────────────────────────
//  5. SAVING
// ──────────────────────────────────────────────────────────────────────
// A list that a page changes itself (areas, families, colors, vehicles, supplier_kinds, job_titles), and deleting any definition.

// Adds a row. → its id. ! Sent again because its answer got lost, it goes with the id of the first time, and the database has it already.
async function addRow(supabase, unanswered, table, values) {
  const name = `add to ${table}`;
  const sent = await unanswered.identify(name, { ...values, request_id: crypto.randomUUID() });
  await unanswered.sendOnce(name, sent, async () => {
    const { error, status } = await supabase.from(table).insert({ ...values, id: sent.requestId });
    const isThereAlready = error?.code === '23505' && error.message.includes(`"${table}_pkey"`);
    if (error && !isThereAlready) {
      throw readableError(error, status);
    }
  });
  return sent.requestId;
}

// Why a row was neither changed nor deleted, without an error: it is gone, it is another version than the one he saw, or he may not.
async function whyNothing(supabase, table, { id, version }) {
  const { data, error, status } = await supabase.from(table).select('version').eq('id', id);
  if (error) {
    return readableError(error, status);
  }
  if (data.length === 0) {
    return new ActionError(GONE_TEXT);
  }
  const isAsHeSaw = data[0].version === version;
  return isAsHeSaw ? new ActionError(REASONS[42501].text, false, REASONS[42501].reason) : new ActionError(CHANGED_TEXT);
}

// row: { id, version } as he saw it, and what it becomes. The database refuses another version (supabase/migrations/…6500_definitions_as_seen.sql).
async function changeRow(supabase, table, { id, ...values }) {
  const { data, error, status } = await supabase.from(table).update(values).eq('id', id).select('id');
  if (error) {
    throw readableError(error, status);
  }
  if (data.length === 0) {
    throw await whyNothing(supabase, table, { id, version: values.version });
  }
  return id;
}

async function deleteRow(supabase, table, { id, version }) {
  const { data, error, status } = await supabase.from(table).delete().eq('id', id).eq('version', version).select('id');
  if (error) {
    throw readableError(error, status);
  }
  if (data.length === 0) {
    throw await whyNothing(supabase, table, { id, version });
  }
}

// Tells the database one content from another under the same request_id: a second try with another amount is not answered as if saved.
const CONTENT_HEADER = 'x-quartz-content';

// Runs one database function: it saves everything the action touches, or nothing. → its answer
async function askDatabase(supabase, name, values, mark = null) {
  const request = supabase.rpc(name, values);
  const { data, error, status } = await (mark === null ? request : request.setHeader(CONTENT_HEADER, mark));
  if (error) {
    throw readableError(error, status);
  }
  return data;
}

// The same, for the screens. ! What is saved once only carries a request_id (crypto.randomUUID()). When isOffline comes back it may be
// saved or not: sending it again, even from another window, never saves it twice.
async function runAction(supabase, unanswered, name, values = {}) {
  if (values.request_id === undefined) {
    return askDatabase(supabase, name, values);
  }
  const { mark, requestId } = await unanswered.identify(name, values);
  const savedBefore = await unanswered.settle(name, requestId, (otherId) => askDatabase(supabase, 'what_became_of', { for_request_id: otherId }));
  if (savedBefore.length > 0) {
    throw new ActionError(`محاولتك السابقة حُفظت ولم يصلك ردها: ${savedBefore.join('، ')}. راجعها أولاً، وإن كانت هذه غيرها فاحفظ مرة ثانية.`,
      false, EARLIER_SAVED);
  }
  return unanswered.sendOnce(name, { mark, requestId }, () => askDatabase(supabase, name, { ...values, request_id: requestId }, mark));
}

// ──────────────────────────────────────────────────────────────────────
//  6. PHOTOS, FILES OF THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
const PHOTO_ENDINGS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// Saves a photo under a name made from its content, so sending the same one again changes nothing.
// → its path, e.g. 'returns/3f2a….jpg'
async function uploadPhoto(supabase, folder, blob) {
  const ending = PHOTO_ENDINGS[blob.type];
  if (ending === undefined) {
    throw new ActionError('نوع الصورة غير مدعوم.');
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  const name = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const path = `${folder}/${name}.${ending}`;

  const { error } = await supabase.storage.from('photos').upload(path, blob, { contentType: blob.type });
  const isAlreadyThere = error !== null && String(error.statusCode) === '409';
  if (error && !isAlreadyThere) {
    throw readableError(error, error.status);
  }
  return path;
}

const PHOTO_ADDRESS_SECONDS = 60 * 60;

// The photos are private: each gets an address that works for an hour. → Map of path → address
async function photoAddresses(supabase, paths) {
  if (paths.length === 0) {
    return new Map();
  }
  const { data, error } = await supabase.storage.from('photos').createSignedUrls(paths, PHOTO_ADDRESS_SECONDS);
  if (error) {
    throw readableError(error, error.status);
  }
  return new Map(data.filter((photo) => photo.signedUrl).map((photo) => [photo.path, photo.signedUrl]));
}

// Only a signed-in employee gets it. Asked for anew each time: the browser must not answer with an old one.
async function readProgramFile(supabase, path) {
  const { data, error } = await supabase.storage.from('program').download(path, {}, { cache: 'no-store' });
  if (error) {
    throw readableError(error, error.status);
  }
  return data;
}

// ──────────────────────────────────────────────────────────────────────
//  7. PUTTING IT TOGETHER
// ──────────────────────────────────────────────────────────────────────
// All of a year but the ton price it opened with: raw_pool() gives that to whoever may see prices.
export const YEAR_COLUMNS = 'id, name, started_on, closed_at, raw_opening_kg';
// He looks at a closed year, and restored a backup without it on another phone.
const YEAR_GONE_TEXT = 'هذه السنة لم تعد موجودة. ارجع إلى السنة الحالية.';

// While the owner looks at a closed year, its id goes with every request in this header: the database answers with that year and
// refuses to save anything (supabase/migrations/…2800_owner_tools.sql).
const YEAR_HEADER = 'x-quartz-year';

// The same `supabase`, with the header on every table and function
function withYear(supabase, yearId) {
  const marked = (request) => request.setHeader(YEAR_HEADER, yearId);
  return {
    rpc: (name, values) => marked(supabase.rpc(name, values)),
    from: (table) => {
      const rows = supabase.from(table);
      return Object.fromEntries(['select', 'insert', 'update', 'delete'].map((verb) => [verb, (...values) => marked(rows[verb](...values))]));
    },
  };
}

// supabase: createClient(PROJECT_URL, PUBLISHABLE_KEY) · session: who is signed in (session.js) · storage: localStorage ·
// deviceLabel: what the owner reads when he approves the phone, e.g. 'iPhone — Safari'
export function createConnection({ supabase, session, storage, deviceLabel }) {
  const askLogin = (body) => askLoginServer(supabase, body).then(({ result }) => result);
  const forgottenPin = (action, username, more = {}) => askLogin({ action, username, device_token: deviceToken(storage), ...more });

  const unanswered = createUnanswered(storage);

  // The rows and the actions, of the open year or of the closed one that he looks at
  function rowsOfYear(yearId) {
    const rows = yearId === null ? supabase : withYear(supabase, yearId);
    const isHis = (query) => (yearId === null ? query.is('closed_at', null) : query.eq('id', yearId));
    return {
      // the row of business_years that every page works with
      readYear:   async () => {
        const [year] = await readRows(rows, 'business_years', { columns: YEAR_COLUMNS, filter: isHis });
        if (year === undefined) {
          throw new ActionError(YEAR_GONE_TEXT);
        }
        return year;
      },
      readRows:   (source, options) => readRows(rows, source, options),
      readRowsOf: (source, column, ids, options) => readRowsOf(rows, source, column, ids, options),
      readMoment: () => readMoment(rows),
      saveRow:    (table, row) => (row.id === undefined ? addRow(rows, unanswered, table, row) : changeRow(rows, table, row)),
      deleteRow:  (table, record) => deleteRow(rows, table, record),
      runAction:  (name, values) => runAction(rows, unanswered, name, values),
    };
  }

  const connection = {
    // iconLook: which look the icon has that he signs in from; undefined in a browser
    logIn:        (username, pin, iconLook) => logIn(supabase, session, storage, deviceLabel, { action: 'login', username, pin, icon_look: iconLook }),
    letPhoneIn:   (username, pin, code) => logIn(supabase, session, storage, deviceLabel, { action: 'let_phone_in', username, pin, code }),
    logOut:       () => logOut(supabase, session, storage),
    numberToSign: () => askLoginServer(supabase, { action: 'passkey_challenge' }).then(({ challenge }) => challenge),
    logInWithPasskey: (signed) => logIn(supabase, session, storage, deviceLabel, { action: 'passkey_login', ...signed }),
    checkMyPin:   (pin) => checkMyPin(supabase, storage, pin),
    changeMyPin:  (oldPin, newPin) => changeMyPin(supabase, storage, oldPin, newPin),
    hasOwner:     () => askLogin({ action: 'has_owner' }).then((answer) => answer === 'yes'),
    isProgramStopped: () => askLogin({ action: 'is_program_stopped' }).then((answer) => answer === 'yes'),
    offerLook:    () => offerLook(supabase, storage),
    // → 'ok', 'wrong_code' or 'done_before'
    createOwner:  ({ setupCode, name, username, pin }) => askLogin({ action: 'create_owner', setup_code: setupCode, name, username, pin }),
    askNewPin:    (username) => forgottenPin('ask_new_pin', username),
    newPinState:  (username) => forgottenPin('new_pin_state', username),
    chooseNewPin: (username, newPin) => forgottenPin('choose_new_pin', username, { new_pin: newPin }),
    // The owner's email. → 'sent', 'wrong', 'locked' (his PIN), 'address_refused' or 'too_soon'
    sendEmailCode: (email, pin) => askLogin({ action: 'send_email_code', email, pin }),
    // → 'ok' or 'wrong'
    saveEmail:    (code) => askLogin({ action: 'save_email', code }),
    // The code that reached him, and the PIN he wants. → 'ok', 'wrong' or 'locked'
    recover:      (username, code, newPin) => forgottenPin('recover', username, { code, new_pin: newPin, device_label: deviceLabel }),
    // did somebody sign in on this phone before, and not sign out? The database still decides if his session is good
    isSignedIn:   () => session.isKept(),
    readAccount:  () => readAccount(supabase, session),
    ...rowsOfYear(null),
    inYear:       (yearId) => ({ ...connection, ...rowsOfYear(yearId) }),
    uploadPhoto:  (folder, blob) => uploadPhoto(supabase, folder, blob),
    photoAddresses: (paths) => photoAddresses(supabase, paths),
    askAssistant: (question) => askServer(supabase, 'assistant', question).then(({ answer }) => answer),
    readPushKey:  () => askServer(supabase, 'push', { action: 'public_key' }).then((answer) => answer.public_key),
    readProgramFile: (path) => readProgramFile(supabase, path),
  };
  return connection;
}

// ════════════════════════════ END OF FILE ════════════════════════════
