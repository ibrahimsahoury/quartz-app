// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/unanswered.js — remembers what was sent and got no answer, so the same thing sent again is never saved twice.
//
//  e.g. an order is sent and saved, but the internet stops before the answer. He goes back, looks at it again and sends it from a new
//  window: it carries the first request_id, and the database answers with the order it has instead of making another.
//
//  ! When he sends something else of the same kind, e.g. the same cheque photographed again, nobody can tell whether it is the same thing.
//    So the database says first what became of the one before it, and he reads that it was saved: settle().
// ══════════════════════════════════════════════════════════════════════
const LIST_KEY  = 'quartz.unanswered';
const SAME_MS   = 15 * 60 * 1000;            // not longer: the same amount from the same customer tomorrow is another payment
const FORGET_MS = 7 * 24 * 60 * 60 * 1000;   // he has looked at it since then

// What can be saved twice by mistake, as he reads it when it was. Anything else is refused the second time by itself: an order is loaded once.
const NAMES = {
  create_order:            (answer) => `طلب المبيعات رقم ${answer.order_number}`,
  save_customer_return:    (answer) => `المرتجع رقم ${answer.number}`,
  save_free_return:        (answer) => `المرتجع رقم ${answer.number}`,
  settle_invoices:         (answer) => `سند القبض رقم ${answer.voucher_number}`,
  add_customer_advance:    (answer) => `الدفعة المقدمة رقم ${answer.number}`,
  pay_supplier:            (answer) => `سند الدفع رقم ${answer.voucher_number}`,
  add_supplier_advance:    (answer) => `الدفعة المقدمة رقم ${answer.number}`,
  cancel_credit:           (answer) => `إلغاء مبلغ ${answer.cancelled}`,
  cancel_supplier_payment: (answer) => `إلغاء مبلغ ${answer.cancelled}`,
  create_raw_purchase:     (answer) => `فاتورة الشراء رقم ${answer.number}`,
  create_iron_purchase:    (answer) => `فاتورة الشراء رقم ${answer.number}`,
  save_adjustment:         (answer) => `التسوية رقم ${answer.number}`,
  create_production:       (answer) => `سند الإنتاج رقم ${answer.number}`,
};

// What tells one sending from another: the action and everything in it, but its request_id
async function markOf(name, { request_id: _id, ...values }) {
  const bytes = new TextEncoder().encode(JSON.stringify([name, values]));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// storage: localStorage, so closing the program in the middle changes nothing
export function createUnanswered(storage, now = Date.now) {
  // [{ name, mark, requestId, sentAt }]
  const readList = () => JSON.parse(storage.getItem(LIST_KEY) ?? '[]').filter(({ sentAt }) => now() - sentAt < FORGET_MS);
  const writeWithout = (requestIds, more = []) =>
    storage.setItem(LIST_KEY, JSON.stringify([...readList().filter((sent) => !requestIds.includes(sent.requestId)), ...more]));

  return {
    // → { mark, requestId }: the id to send it with, which is an old one when it was sent before without an answer
    async identify(name, values) {
      const mark = await markOf(name, values);
      const sameOne = readList().find((sent) => sent.mark === mark && now() - sent.sentAt < SAME_MS);
      return { mark, requestId: sameOne?.requestId ?? values.request_id };
    },

    // Before sending: what became of the others like it that got no answer? askWhatBecameOf(requestId): the database's what_became_of()
    // → the names of those that were saved, each told once. e.g. ['الدفعة المقدمة رقم 3']
    async settle(name, requestId, askWhatBecameOf) {
      const others = NAMES[name] === undefined ? [] : readList().filter((sent) => sent.name === name && sent.requestId !== requestId);
      const known = [];
      for (const other of others) {
        known.push({ requestId: other.requestId, ...await askWhatBecameOf(other.requestId) });
      }
      writeWithout(known.filter(({ was }) => was !== 'unknown').map((other) => other.requestId));
      return known.filter(({ was }) => was === 'saved').map(({ answer }) => NAMES[name](answer));
    },

    // Sends it with send(). It stays written down until an answer comes: after that the next one like it is another one.
    async sendOnce(name, { mark, requestId }, send) {
      writeWithout([requestId], [{ name, mark, requestId, sentAt: now() }]);
      try {
        const answer = await send();
        writeWithout([requestId]);
        return answer;
      } catch (error) {
        if (!error.isOffline) {
          writeWithout([requestId]);
        }
        throw error;
      }
    },
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
