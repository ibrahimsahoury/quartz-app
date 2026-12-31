// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/questions.js — one question to the server in two forms: a text that is the same every time it is asked (memory.js keeps the
//  answers by it), and the words in which the database takes several questions in one request (together.js).
//
//  A question that hangs on another one: { source, column, take, options }. It asks for the rows whose `column` is what stands in the column
//  `take` of that other one's rows, e.g. the lines of the papers of a list: { source: 'invoice_lines_view', column: 'invoice_id', take: 'id' }.
//  Whoever reads the papers says that he will ask for it (readRows(…, { brings: [LINES] })), and it comes in the same request. Then he asks for
//  it as ever, with readHanging(connection, papers, LINES), and finds it on the phone; where nothing came with the papers, the server is asked.
//
//  A question for the last rows alone: readRows(…, { orderBy, last: [from, to] }). Counted from the end of that order, and the last one comes first,
//  e.g. [0, 60] = the 60 newest papers, [60, 120] = the 60 before them. So the first cards of a list don't wait until the list itself is here.
//
//  A question for the papers of a whole year says so: readRows(…, { isLong: true }). On a slow phone its answer takes seconds, so whatever stands beside
//  it on the page is asked for in the same request (memory.js, foresee).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT A FILTER ASKS FOR
//    2. AS A TEXT
//    3. WHAT HANGS ON THE ROWS OF ANOTHER QUESTION
//    4. AS ONE OF SEVERAL IN A REQUEST
// ══════════════════════════════════════════════════════════════════════

// The database functions that only read. ! Any other one counts as a save: what was read before it is read anew before it is shown.
export const READING = ['customer_balances', 'customer_money', 'definition_uses', 'has_movements', 'home_numbers', 'iron_summary', 'my_notifications',
  'raw_item_prices', 'raw_pool', 'restore_number', 'stock_report', 'stop_refusal', 'supplier_balances', 'year_blockers'];

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT A FILTER ASKS FOR
// ──────────────────────────────────────────────────────────────────────
// e.g. (query) => query.eq('id', 5).is('closed_at', null) → [['eq', 'id', 5], ['is', 'closed_at', null]]
function callsOf(filter) {
  const calls = [];
  // stands in for Supabase's query: whatever is called on it is written down
  const writer = new Proxy({}, {
    get: (_query, verb) => (...values) => {
      calls.push([verb, ...values]);
      return writer;
    },
  });
  filter(writer);
  return calls;
}

// ──────────────────────────────────────────────────────────────────────
//  2. AS A TEXT
// ──────────────────────────────────────────────────────────────────────
// One text for one question, the same every time it is asked. of: what readRowsOf() adds, the column and its ids (idsOf)
export const questionOf = (yearId, source, { columns, orderBy, last, filter = () => {} } = {}, ...of) =>
  JSON.stringify([yearId, source, columns, orderBy, last, callsOf(filter), ...of]);

// Each id once and in one order: the same rows are the same question, in whatever order they stood
export const idsOf = (ids) => [...new Set(ids)].sort();

// ──────────────────────────────────────────────────────────────────────
//  3. WHAT HANGS ON THE ROWS OF ANOTHER QUESTION
// ──────────────────────────────────────────────────────────────────────
const idsIn = (rows, take) => idsOf(rows.map((row) => row[take]).filter((id) => id !== null));

export const readHanging = (connection, rows, { source, column, take, options }) => connection.readRowsOf(source, column, idsIn(rows, take), options);

// The texts of what hangs on these rows. brings: as in the options of their own question
export const textsOn = (yearId, rows, brings = []) =>
  brings.map(({ source, column, take, options }) => questionOf(yearId, source, options, column, idsIn(rows, take)));

// What came together with these rows, as if each had been asked for by itself. brought: the answers to `brings`, in its order:
// [{ told: its rows, brought: what came with those }]. → [{ question: its text, told: its rows, brought: the texts of what came with those }]
export function broughtWith(yearId, rows, brings = [], brought = []) {
  const texts = textsOn(yearId, rows, brings);
  return brought.flatMap(({ told, brought: more }, index) => {
    const withIt = broughtWith(yearId, told, brings[index].options?.brings, more);
    return [{ question: texts[index], told, brought: withIt.map(({ question }) => question) }, ...withIt];
  });
}

// ──────────────────────────────────────────────────────────────────────
//  4. AS ONE OF SEVERAL IN A REQUEST
// ──────────────────────────────────────────────────────────────────────
// The conditions that the database's door for several questions knows (supabase/migrations/…4100_read_together.sql, condition_text)
const KNOWN_VERBS = ['eq', 'gt', 'gte', 'in', 'is', 'lt', 'lte', 'not'];
const PLAIN_NAME  = /^(?:\*|[a-z_]+)$/;

function hangingQuestion({ source, column, take, options }) {
  const question = rowsQuestion(source, options);
  return question && { ...question, hangsBy: { column, take } };
}

// Rows, as that door takes them; hangsBy and brings are for together.js. of: the column and its ids, for readRowsOf().
// → null: that door has no words for it, e.g. for columns of another table inside the row ('items(name)'); it is asked alone then.
export function rowsQuestion(source, { columns = '*', orderBy = ['id'], last, filter = () => {}, brings = [] } = {}, ...of) {
  const names = columns.split(',').map((name) => name.trim());
  const where = [...(of.length > 0 ? [['in', ...of]] : []), ...callsOf(filter)];
  const hanging = brings.map(hangingQuestion);
  const isSaid = names.every((name) => PLAIN_NAME.test(name)) && where.every(([verb]) => KNOWN_VERBS.includes(verb)) && !hanging.includes(null);
  return isSaid ? { source, columns: names, where, order: orderBy, ...(last && { last }), brings: hanging } : null;
}

// How many rows these would be. → null: as rowsQuestion()
export function countQuestion(source, { filter } = {}) {
  const question = rowsQuestion(source, { filter });
  return question && { ...question, count_only: true };
}

// A function that only reads, as that door takes it. → null: this one saves
export const actionQuestion = (name, values = {}) => (READING.includes(name) ? { action: name, values, brings: [] } : null);

// ════════════════════════════ END OF FILE ════════════════════════════
