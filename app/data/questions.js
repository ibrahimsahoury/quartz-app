// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/questions.js — one text for one question to the server, the same every time it is asked: memory.js keeps the answers by it
// ══════════════════════════════════════════════════════════════════════

// The database functions that only read. ! Any other one counts as a save: what was read before it is read anew before it is shown.
export const READING = ['customer_balances', 'customer_money', 'definition_uses', 'has_movements', 'home_numbers', 'iron_summary', 'my_notifications',
  'raw_item_prices', 'raw_pool', 'restore_number', 'stock_report', 'stop_refusal', 'supplier_balances', 'year_blockers'];

// What a filter asks for. e.g. (query) => query.eq('id', 5).is('closed_at', null) → [['eq', 'id', 5], ['is', 'closed_at', null]]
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

// One text for one question, the same every time it is asked. of: what readRowsOf() adds, the column and its ids
export const questionOf = (yearId, source, { columns, orderBy, filter = () => {} } = {}, ...of) =>
  JSON.stringify([yearId, source, columns, orderBy, callsOf(filter), ...of]);

// ════════════════════════════ END OF FILE ════════════════════════════
