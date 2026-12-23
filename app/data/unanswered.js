// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/unanswered.js — remembers what was sent and got no answer, so the same thing sent again is never saved twice.
//
//  e.g. an order is sent and saved, but the internet stops before the answer. He goes back, looks at it again and sends it from a new
//  window: it carries the first request_id, and the database answers with the order it has instead of making another.
// ══════════════════════════════════════════════════════════════════════
const LIST_KEY = 'quartz.unanswered';
const KEPT_MS  = 15 * 60 * 1000;   // not longer: the same amount from the same customer tomorrow is another payment

// What tells one sending from another: the action and everything in it, but its request_id
async function markOf(name, { request_id: _id, ...values }) {
  const bytes = new TextEncoder().encode(JSON.stringify([name, values]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// storage: localStorage, so closing the program in the middle changes nothing
export function createUnanswered(storage, now = Date.now) {
  const readList = () => JSON.parse(storage.getItem(LIST_KEY) ?? '[]').filter(({ sentAt }) => now() - sentAt < KEPT_MS);
  const others = (mark) => readList().filter((sent) => sent.mark !== mark);
  const writeList = (list) => storage.setItem(LIST_KEY, JSON.stringify(list));

  return {
    // Before sending. → { mark, requestId }: the id to send it with, which is an old one when it was sent before without an answer
    async write(name, values) {
      const mark = await markOf(name, values);
      const requestId = readList().find((sent) => sent.mark === mark)?.requestId ?? values.request_id;
      writeList([...others(mark), { mark, requestId, sentAt: now() }]);
      return { mark, requestId };
    },
    // The answer came: the next one like it is another one.
    strike: (mark) => writeList(others(mark)),
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
