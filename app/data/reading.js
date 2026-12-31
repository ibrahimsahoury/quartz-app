// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/reading.js — what is asked of the database: one function of it, rows of a table or a view, several questions in one request.
//
//  supabase, everywhere here: Supabase's client, or the same with a closed year in its requests (withYear in connection.js).
//  ! Only connection.js calls these: there each question belongs to a session, and a page gets its answer only while that session is his.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. ONE FUNCTION
//    2. ROWS
//    3. SEVERAL QUESTIONS AT ONCE
// ══════════════════════════════════════════════════════════════════════
import { noAnswer, readAnswer, readSomething, stillChanging } from './errors.js';
import { isRightAnswer } from './right-answers.js';

// The gate of the database (PostgREST) says so when it knows no function of that name
export const NO_SUCH_FUNCTION = 'PGRST202';

// ──────────────────────────────────────────────────────────────────────
//  1. ONE FUNCTION
// ──────────────────────────────────────────────────────────────────────
// What came for the function of that name → its answer. ! A yes that is not the answer of this function came from something on the way, and proves
// nothing (right-answers.js).
export function rightAnswer(name, came) {
  const answer = readAnswer(came);
  if (!isRightAnswer(name, answer, came.status)) {
    throw noAnswer(answer);
  }
  return answer;
}

// Runs one database function: it saves everything the action touches, or nothing. → its answer
export async function askDatabase(supabase, name, values, headers = {}) {
  let request = supabase.rpc(name, values);
  for (const [header, value] of Object.entries(headers)) {
    request = request.setHeader(header, value);
  }
  return rightAnswer(name, await request);
}

// The same text twice: nobody saved anything between the two (supabase/migrations/…5900_one_moment.sql).
export const readMoment = (supabase) => askDatabase(supabase, 'moment_now', {});

// ──────────────────────────────────────────────────────────────────────
//  2. ROWS
// ──────────────────────────────────────────────────────────────────────
// Supabase gives at most this many rows in one answer.
const PAGE_ROWS = 1000;
const MOST_TRIES = 5;

// One answer of Supabase: the rows from this place on, or the last ones alone (questions.js: fewer than PAGE_ROWS, the last one first).
async function readPage(supabase, source, { columns = '*', orderBy = ['id'], last, filter = (query) => query }, from) {
  const [start, end] = last ?? [from, from + PAGE_ROWS];
  let query = filter(supabase.from(source).select(columns));
  for (const column of orderBy) {
    query = query.order(column, { ascending: last === undefined });
  }
  const rows = readSomething(await query.range(start, end - 1));
  if (!Array.isArray(rows)) {
    throw noAnswer(rows);
  }
  return rows;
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

// Every row of a table or a view, each once. `orderBy` must end with a column that never repeats.
// e.g. readRows('customers', { columns: 'id, name', orderBy: ['sort_order', 'id'] })
// ! A list that is longer than one answer is read until nobody saved anything around its answers: only then they are true together. e.g. 10
// pieces go from one invoice to another while a year is read: they are never on both, nor on neither. That it came twice alike proves nothing:
// they may have gone there and back both times.
export async function readRows(supabase, source, options = {}) {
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

// How many rows readRows() would give, without the rows. ! One of them is asked for all the same: an answer without any tells no reason of a refusal.
export async function countRows(supabase, source, { filter = (query) => query } = {}) {
  const answer = await filter(supabase.from(source).select('id', { count: 'exact' })).limit(1);
  const rows = readSomething(answer);
  if (typeof answer.count !== 'number') {   // it stands beside the rows, and only the database's gate writes it there
    throw noAnswer(rows);
  }
  return answer.count;
}

// The ids travel in the address of the request, and an address has a limit.
const IDS_IN_ONE_REQUEST = 100;

// The rows whose `column` is one of these ids. e.g. readRowsOf('invoice_lines_view', 'invoice_id', ids, { columns: 'id, qty' })
export async function readRowsOf(supabase, source, column, ids, { filter = (query) => query, ...options } = {}) {
  const requests = [];
  for (let start = 0; start < ids.length; start += IDS_IN_ONE_REQUEST) {
    const someIds = ids.slice(start, start + IDS_IN_ONE_REQUEST);
    requests.push(readRows(supabase, source, { ...options, filter: (query) => filter(query.in(column, someIds)) }));
  }
  return (await Promise.all(requests)).flat();
}

// ──────────────────────────────────────────────────────────────────────
//  3. SEVERAL QUESTIONS AT ONCE
// ──────────────────────────────────────────────────────────────────────
// questions: as rowsQuestion() and actionQuestion() write them (questions.js). → { moment, answers: one for each, in their order }, all of
// them true at that moment (supabase/migrations/…4100_read_together.sql). null: this database has no such door yet.
// ! One refusal among them refuses them all: whoever asked then asks each one alone (together.js).
export async function readTogether(supabase, questions) {
  const answer = await supabase.rpc('read_together', { asked: questions });
  return answer.error?.code === NO_SUCH_FUNCTION ? null : rightAnswer('read_together', answer);
}

// ════════════════════════════ END OF FILE ════════════════════════════
