// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/connection.js — the app's one door to the database: signing in, reading rows, running actions.
//
//  The screens never talk to Supabase themselves. They get a `connection` made here:
//    connection.logIn(username, pin, iconLook) · letPhoneIn(username, pin, code) · logOut(its) · createOwner(…) · askNewPin(…) · newPinState(…) · chooseNewPin(…)
//    connection.numberToSign() · logInWithPasskey(signed): with the face or the finger (passkey.js) · checkMyPin(pin) · changeMyPin(old, new)
//    connection.hasOwner() · isProgramStopped(): did the owner stop it for everybody? · sendEmailCode(…) · saveEmail(…) · recover(…): his email
//    connection.offerLook(): a name and a picture for the app on a new phone (look.js)
//    connection.isSignedIn() · readAccount(): who is signed in · readAccountNow(): the same, with the server's moment (memory.js)
//    connection.readRows(source, options) · readRowsOf(source, column, ids, options)
//    connection.readYear() · inYear(id): the same connection for a page, in a closed year that he looks at; null is the open one
//    connection.readMoment(): one text for as long as nobody saves anything (memory.js)
//    connection.readProgramFile(path): a file of the program itself, for the login page
//    connection.askAssistant({ task, photo, or sound and its sound_type, choices }): what is read in a photo, or heard in a recording
//    connection.readPushKey(): the key that a phone agrees to when it wants notifications (push.js)
//    connection.saveRow(table, row): with the id and the version of the one that he changes · deleteRow(table, { id, version })
//    connection.runAction(name, values) · uploadPhoto(folder, blob) · photoAddresses(paths)
//    connection.whatBecameOf(name, requestId): of one sending that got no answer → { was, name } (unanswered.js, askAbout)
//  Every failure is an ActionError whose message can be shown to the employee as it is (errors.js).
//  ! What was asked for a session that is gone meanwhile ends without a word, but what a save answered (own-session.js). A page's
//    connection (inYear) belongs to the session it was made in: what the page asks in a later one is not sent.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THIS PHONE
//    2. SIGNING IN
//    3. READING
//    4. SAVING
//    5. PHOTOS, FILES OF THE PROGRAM
//    6. PUTTING IT TOGETHER
// ══════════════════════════════════════════════════════════════════════
import { createDoneOnce, isChange } from './done-once.js';
import {
  ActionError, CHANGED_TEXT, databaseRefusal, earlierSaved, functionError, GONE_TEXT, isObject, noAnswer, photoError, readableError, readAnswer,
  readSomething, REASONS, stillChanging,
} from './errors.js';
import { hashOfBytes } from './hash.js';
import { createOwnSession } from './own-session.js';
import { forgetLock, isHisPin, knowsPin, rememberPin } from './screen-lock.js';
import { createUnanswered } from './unanswered.js';

// the screens know only this file
export {
  ActionError, CHANGING, LEFT, OTHER_IN, readAfterRefusal, SAVED_BEFORE, SENT_OUT, tellFailure, tellingMayBeDone, tellsOfNews, TOO_OLD_TEXT,
  whileWanted,
} from './errors.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THIS PHONE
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
//  2. SIGNING IN
// ──────────────────────────────────────────────────────────────────────
// Every request to a server function (supabase/functions): 'login', 'assistant' or 'push'. → its answer
async function askServer(supabase, name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    throw functionError(error);
  }
  if (!isObject(data)) {
    throw noAnswer(data);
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

// The gate of the database (PostgREST) says so when it knows no function of that name
const NO_SUCH_FUNCTION = 'PGRST202';

// Who is signed in, with his permissions, and the server's moment in the same answer (supabase/migrations/…2700_account_now.sql).
// → { account, moment }. account: null when the owner stopped him, or his session was closed. moment: as readMoment() tells it,
// or null when it did not come.
// ! A database from before that part has no such door: its my_account is asked then, as the program did before, and no moment comes.
async function readAccountNow(supabase, session) {
  try {
    const answer = await supabase.rpc('account_now', {});
    if (answer.error?.code === NO_SUCH_FUNCTION) {
      return { account: await askDatabase(supabase, 'my_account', {}), moment: null };
    }
    return readSomething(answer);
  } catch (error) {
    if (session.isKept()) {
      throw error;
    }
    return { account: null, moment: null };   // Supabase would not renew it, so the question was a stranger's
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

// its: the mark of the session that ends (session.js). ! That one only: the one that another window of this phone began meanwhile stays.
// ! Closes the session in the database first. Without internet it is still forgotten on this phone.
async function logOut(supabase, session, storage, its) {
  if (session.keepsOther(its)) {
    return session.end(its);   // nothing of the other one ends: only this window is nobody's from now on
  }
  forgetLock(storage);
  // ! log_out carries the token that the phone keeps by then: a due one is renewed first, and he may sign in from another window meanwhile.
  const closeIt = () => (session.keepsOther(its) ? { error: null } : supabase.rpc('log_out'));
  await session.accessToken().then(closeIt).then(({ error }) => error && console.error(error)).catch(console.error);
  await session.end(its);
}

// ──────────────────────────────────────────────────────────────────────
//  3. READING
// ──────────────────────────────────────────────────────────────────────
// Supabase gives at most this many rows in one answer.
const PAGE_ROWS = 1000;
const MOST_TRIES = 5;

// One answer of Supabase: the rows from this place on.
async function readPage(supabase, source, { columns = '*', orderBy = ['id'], filter = (query) => query }, from) {
  let query = filter(supabase.from(source).select(columns));
  for (const column of orderBy) {
    query = query.order(column);
  }
  return readSomething(await query.range(from, from + PAGE_ROWS - 1));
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
// ! A list that is longer than one answer is read until nobody saved anything around its answers: only then they are true together. e.g. 10
// pieces go from one invoice to another while a year is read: they are never on both, nor on neither. That it came twice alike proves nothing:
// they may have gone there and back both times.
async function readRows(supabase, source, options = {}) {
  const firstRows = await readPage(supabase, source, options, 0);
  if (firstRows.length < PAGE_ROWS) {
    return firstRows;
  }
  let momentBefore = await readMoment(supabase);
  for (let tries = 0; tries < MOST_TRIES; tries += 1) {
    const rows = await readPages(supabase, source, options);
    const momentAfter = await readMoment(supabase);
    if (momentAfter === momentBefore) {
      return rows;
    }
    momentBefore = momentAfter;
  }
  throw stillChanging();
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
//  4. SAVING
// ──────────────────────────────────────────────────────────────────────
// A list that a page changes itself (areas, families, colors, vehicles, supplier_kinds, job_titles), and deleting any definition.

// Every save says the moment of what stands in the page it comes from: the database refuses one from before the last restore or clearing
// (supabase/migrations/…162600_before_any_restore.sql). moment: undefined when nothing stands in a page → the request, saying it
const MOMENT_HEADER = 'x-quartz-moment';
const momentSaid    = (moment) => (moment === undefined ? {} : { [MOMENT_HEADER]: moment });
const sayingMoment  = (request, moment) => (moment === undefined ? request : request.setHeader(MOMENT_HEADER, moment));

// Adds a row. → its id. ! Sent again because its answer got lost, it goes with the id of the first time, and the database has it already.
async function addRow(supabase, unanswered, table, values, moment) {
  const name = `add to ${table}`;
  const sent = await unanswered.identify(name, { ...values, request_id: crypto.randomUUID() });
  return unanswered.sendOnce(name, sent, async () => {
    const answer = await sayingMoment(supabase.from(table).insert({ ...values, id: sent.requestId }), moment);
    const isThereAlready = answer.error?.code === '23505' && String(answer.error.message).includes(`"${table}_pkey"`);
    if (!isThereAlready) {
      readAnswer(answer);
    }
    return sent.requestId;
  });
}

// Why a row was neither changed nor deleted, without an error: it is gone, it is another version than the one he saw, or he may not.
async function whyNothing(supabase, table, { id, version }) {
  const rows = readSomething(await supabase.from(table).select('version').eq('id', id));
  if (rows.length === 0) {
    return databaseRefusal(GONE_TEXT);
  }
  const isAsHeSaw = rows[0].version === version;
  return isAsHeSaw ? databaseRefusal(REASONS[42501].text, REASONS[42501].reason) : databaseRefusal(CHANGED_TEXT);
}

// The number of what is saved, and what tells one content from another under the same number: a second try with another amount is not answered as if
// it was saved.
const ONCE_HEADER    = 'x-quartz-once';
const CONTENT_HEADER = 'x-quartz-content';
const NOT_ONE_ROW    = 'PGRST116';   // PostgREST's answer to single()

// Changes or deletes the one row that `request` is about, once. ! single(): when it finds none, the database takes everything back, the number too.
async function changeOne(supabase, request, table, seen, { number, mark }, moment) {
  const once = request.select('id').setHeader(ONCE_HEADER, number).setHeader(CONTENT_HEADER, mark);
  const answer = await sayingMoment(once, moment).single();
  if (answer.error?.code === NOT_ONE_ROW) {
    throw await whyNothing(supabase, table, seen);
  }
  readSomething(answer);
}

// row: { id, version } as he saw it, and what it becomes. The database refuses another version (supabase/migrations/…6500_definitions_as_seen.sql).
async function changeRow(supabase, doOnce, table, { id, ...values }, moment) {
  const { version } = values;
  await doOnce(`change ${table}`, { id, seen_version: version, ...values }, (sent) =>
    changeOne(supabase, supabase.from(table).update(values).eq('id', id), table, { id, version }, sent, moment));
  return id;
}

const deleteRow = (supabase, doOnce, table, { id, version }, moment) => doOnce(`delete ${table}`, { id, seen_version: version }, (sent) =>
  changeOne(supabase, supabase.from(table).delete().eq('id', id).eq('version', version), table, { id, version }, sent, moment));

// Runs one database function: it saves everything the action touches, or nothing. → its answer
async function askDatabase(supabase, name, values, headers = {}) {
  let request = supabase.rpc(name, values);
  for (const [header, value] of Object.entries(headers)) {
    request = request.setHeader(header, value);
  }
  return readAnswer(await request);
}

// The same, for the screens. ! What makes something new carries a request_id (crypto.randomUUID()), and a change what he saw (seen_version…). When
// isOffline comes back it may be saved or not: sending it again, a new thing even from another window, never saves it twice.
// moment: of the page that a save comes from (momentSaid); what only reads says none.
async function runAction(supabase, { unanswered, doOnce }, name, values = {}, moment = undefined) {
  const said = momentSaid(moment);
  if (values.request_id === undefined) {
    return isChange(name, values)
      ? doOnce(name, values, ({ number, mark }) => askDatabase(supabase, name, values, { [ONCE_HEADER]: number, [CONTENT_HEADER]: mark, ...said }))
      : askDatabase(supabase, name, values, said);
  }
  const { mark, requestId } = await unanswered.identify(name, values);
  const savedBefore = await unanswered.settle(name, requestId, (otherId) => askDatabase(supabase, 'what_became_of', { for_request_id: otherId }));
  if (savedBefore.length > 0) {
    throw earlierSaved(savedBefore);
  }
  const headers = { [CONTENT_HEADER]: mark, ...said };
  return unanswered.sendOnce(name, { mark, requestId }, () => askDatabase(supabase, name, { ...values, request_id: requestId }, headers));
}

// ──────────────────────────────────────────────────────────────────────
//  5. PHOTOS, FILES OF THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
const PHOTO_ENDINGS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

// What the library made of Storage's answer. ! When an answer breaks off in the middle, goes silent (patient-fetch.js) or is none of Storage's
// (null, a number), it throws the browser's own error instead of handing it on. Such an error has no status.
const fromStorage = (asked) => asked.catch((error) => ({ data: null, error }));

// Saves a photo under a name made from its content, so sending the same one again changes nothing.
// → its path, e.g. 'returns/3f2a….jpg'
async function uploadPhoto(supabase, folder, blob) {
  const ending = PHOTO_ENDINGS[blob.type];
  if (ending === undefined) {
    throw new ActionError('نوع الصورة غير مدعوم.', false, '', true);   // as final as a refusal: the next time it is the same photo
  }
  const path = `${folder}/${await hashOfBytes(await blob.arrayBuffer())}.${ending}`;

  const { data, error } = await fromStorage(supabase.storage.from('photos').upload(path, blob, { contentType: blob.type }));
  const isAlreadyThere = error !== null && String(error.statusCode) === '409';
  if (isAlreadyThere) {
    return path;
  }
  if (error) {
    throw photoError(error);
  }
  if (typeof data.fullPath !== 'string') {   // Storage says where it lies; another word under a yes is not its own
    throw noAnswer(data);
  }
  return path;
}

const PHOTO_ADDRESS_SECONDS = 60 * 60;

// The photos are private: each gets an address that works for an hour. → Map of path → address
async function photoAddresses(supabase, paths) {
  if (paths.length === 0) {
    return new Map();
  }
  const { data, error } = await fromStorage(supabase.storage.from('photos').createSignedUrls(paths, PHOTO_ADDRESS_SECONDS));
  if (error) {
    throw readableError(error, error.status ?? 0);
  }
  if (!data.every(({ path }) => typeof path === 'string')) {
    throw noAnswer(data);
  }
  return new Map(data.filter((photo) => photo.signedUrl).map((photo) => [photo.path, photo.signedUrl]));
}

// Only a signed-in employee gets it. Asked for anew each time: the browser must not answer with an old one.
async function readProgramFile(supabase, path) {
  const { data, error } = await fromStorage(supabase.storage.from('program').download(path, {}, { cache: 'no-store' }));
  if (error) {
    throw readableError(error, error.status ?? 0);   // without a status nothing whole arrived: it was cut on its way
  }
  return data;
}

// ──────────────────────────────────────────────────────────────────────
//  6. PUTTING IT TOGETHER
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

// supabase: createClient(PROJECT_URL, PUBLISHABLE_KEY) · session: who is signed in (session.js) · storage: phone-memory.js ·
// deviceLabel: what the owner reads when he approves the phone, e.g. 'iPhone — Safari'
export function createConnection({ supabase, session, storage, deviceLabel }) {
  const askLogin = (body) => askLoginServer(supabase, body).then(({ result }) => result);
  const forgottenPin = (action, username, more = {}) => askLogin({ action, username, device_token: deviceToken(storage), ...more });

  const once = { unanswered: createUnanswered(storage, Date.now, session.whose), doOnce: createDoneOnce() };   // the list knows whose each sending is
  const own = createOwnSession(session.isOtherIn);   // a session's questions end with it; not asked of what needs no session, nor of who is signed in
  const signIn = (who) => logIn(supabase, session, storage, deviceLabel, who);   // who: as logIn() takes it

  // What is asked for whoever is signed in: the rows and the actions of the open year (null) or of the closed one that he looks at, and
  // what belongs to no year. asked: { reading, saving } of own-session.js: the phone's own, or those of a page (ofNow)
  function questionsOf(asked, yearId) {
    const rows = yearId === null ? supabase : withYear(supabase, yearId);
    const isHis = (query) => (yearId === null ? query.is('closed_at', null) : query.eq('id', yearId));
    return {
      // the row of business_years that every page works with
      readYear:   () => asked.reading(async () => {
        const [year] = await readRows(rows, 'business_years', { columns: YEAR_COLUMNS, filter: isHis });
        if (year === undefined) {
          throw new ActionError(YEAR_GONE_TEXT);
        }
        return year;
      }),
      readRows:   (source, options) => asked.reading(() => readRows(rows, source, options)),
      readRowsOf: (source, column, ids, options) => asked.reading(() => readRowsOf(rows, source, column, ids, options)),
      readMoment: () => asked.reading(() => readMoment(rows)),
      // moment: what the page of a save says (data/said-moment.js)
      saveRow:    (table, row, moment) => asked.saving(() =>
        (row.id === undefined ? addRow(rows, once.unanswered, table, row, moment) : changeRow(rows, once.doOnce, table, row, moment))),
      deleteRow:  (table, record, moment) => asked.saving(() => deleteRow(rows, once.doOnce, table, record, moment)),
      // ! an action may save: what it answers is told also when his session is gone by then
      runAction:  (name, values, moment) => asked.saving(() => runAction(rows, once, name, values, moment)),
      changeMyPin:  (oldPin, newPin) => asked.saving(() => changeMyPin(supabase, storage, oldPin, newPin)),
      // The code that reached the owner's email. → 'ok' or 'wrong'
      saveEmail:    (code) => asked.saving(() => askLogin({ action: 'save_email', code })),
      whatBecameOf: (name, requestId) => asked.reading(
        () => once.unanswered.askAbout(name, requestId, (id) => askDatabase(supabase, 'what_became_of', { for_request_id: id }))),
      uploadPhoto:  (folder, blob) => asked.saving(() => uploadPhoto(supabase, folder, blob)),
      photoAddresses: (paths) => asked.reading(() => photoAddresses(supabase, paths)),
      askAssistant: (question) => asked.reading(() => askServer(supabase, 'assistant', question).then(({ answer }) => answer)),
      readPushKey:  () => asked.reading(() => askServer(supabase, 'push', { action: 'public_key' }).then((answer) => answer.public_key)),
    };
  }

  const connection = {
    // iconLook: which look the icon has that he signs in from; undefined in a browser
    logIn:        (username, pin, iconLook) => signIn({ action: 'login', username, pin, icon_look: iconLook }),
    letPhoneIn:   (username, pin, code) => signIn({ action: 'let_phone_in', username, pin, code }),
    // ! his session ends for this phone in the moment he presses, not when the server has answered
    logOut:       (its = session.markOfHis()) => { own.begin(); return logOut(supabase, session, storage, its); },
    sessionMark:  () => session.markOfHis(),   // which session of his the phone keeps now (session.js)
    isOtherIn:    () => session.isOtherIn(),   // or the one of another employee, who signed in from another window?
    keepsOtherSession: (its) => session.keepsOther(its),   // another one by now than the one with this mark?
    numberToSign: () => askLoginServer(supabase, { action: 'passkey_challenge' }).then(({ challenge }) => challenge),
    logInWithPasskey: (signed) => signIn({ action: 'passkey_login', ...signed }),
    checkMyPin:   (pin) => own.reading(() => checkMyPin(supabase, storage, pin)),   // ! the PIN that the phone knows is of whoever signed in last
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
    // The code that reached him, and the PIN he wants. → 'ok', 'wrong' or 'locked'
    recover:      (username, code, newPin) => forgottenPin('recover', username, { code, new_pin: newPin, device_label: deviceLabel }),
    // did somebody sign in on this phone before, and not sign out? The database still decides if his session is good
    isSignedIn:   () => session.isKept(),
    readAccount:  async () => (await readAccountNow(supabase, session)).account,
    readAccountNow: () => readAccountNow(supabase, session),
    ...questionsOf(own, null),
    // ! For a page that is made now (data/memory.js): it belongs to the session of this moment. What it asks in a later one is not sent,
    // nor is who is signed in: the next one's account is no answer about its own employee (data/delivery-outbox.js)
    inYear:       (yearId) => {
      const its = own.ofNow();
      return { ...connection, ...questionsOf(its, yearId), readAccount: () => its.reading(connection.readAccount) };
    },
    readProgramFile: (path) => readProgramFile(supabase, path),
  };
  return connection;
}

// ════════════════════════════ END OF FILE ════════════════════════════
