// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/unanswered.js — remembers what was sent and got no answer, so the same thing sent again is never saved twice.
//
//  e.g. an order is sent and saved, but the internet stops before the answer. He goes back, looks at it again and sends it from a new
//  window: it carries the first request_id, and the database answers with the order it has instead of making another.
//
//  ! When he sends something else of the same kind, e.g. the same cheque photographed again, nobody can tell whether it is the same thing.
//    So the database says first what became of the one before it, and he reads that it was saved: settle().
//  ! «Not saved» is true of the copy that stands there when it is asked. Another one may be brought back after that, one that holds the sending. So it
//    stays written down, as closed, until the database has taken the next one like it: it takes nothing of before a restore, so none came between.
//  ! Two may use one phone, and the list is the phone's. Each sending says whose it is, and nobody's work looks at another one's: the
//    database's question would close a sending of the other one that has not arrived yet, in the asker's name (public.what_became_of),
//    and the other one's draft could never be saved after that.
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';
import { BEFORE_RESTORE, noAnswer } from './errors.js';
import { hashOf } from './hash.js';
import { isAnswerOfDone } from './right-answers.js';

const LIST_KEY  = 'quartz.unanswered';
const SAME_MS   = 15 * 60 * 1000;            // not longer: the same amount from the same customer tomorrow is another payment
const FORGET_MS = 7 * 24 * 60 * 60 * 1000;   // he has looked at it since then

// A payment that took no new money has no voucher: it came out of a balance in favour of whoever pays.
// e.g. «تسديد 40 د.أ من رصيده على الفاتورة INV-0001»
function paymentName(voucher, fromBalance, { voucher_number: number, used_credit: usedCredit, papers = [] }) {
  if (number !== null) {
    return `${voucher} رقم ${number}`;
  }
  return `تسديد ${usedCredit} د.أ ${fromBalance} على ${papers.join(' و')}`;
}

// What can be saved twice by mistake, as he reads it when it was. Anything else is refused the second time by itself: an order is loaded once.
// ! No name is added for askAbout() alone: settle() asks about the others of every action that stands here, and the question closes them.
//   A delivery of the driver that still waits on his phone (delivery-outbox.js) could never be saved after the next one was sent.
const NAMES = {
  create_order:            (answer) => `طلب المبيعات رقم ${answer.order_number}`,
  save_customer_return:    (answer) => `المرتجع رقم ${answer.number}`,
  save_free_return:        (answer) => `المرتجع رقم ${answer.number}`,
  settle_invoices:         (answer) => paymentName('سند القبض', 'من رصيده', answer),
  add_customer_advance:    (answer) => `الدفعة المقدمة رقم ${answer.number}`,
  pay_supplier:            (answer) => paymentName('سند الصرف', 'من رصيدنا عنده', answer),
  add_supplier_advance:    (answer) => `الدفعة المقدمة رقم ${answer.number}`,
  cancel_credit:           (answer) => `إلغاء مبلغ ${answer.cancelled}`,
  cancel_supplier_payment: (answer) => `إلغاء مبلغ ${answer.cancelled}`,
  create_raw_purchase:     (answer) => `فاتورة الشراء رقم ${answer.number}`,
  create_iron_purchase:    (answer) => `فاتورة الشراء رقم ${answer.number}`,
  save_adjustment:         (answer) => `التسوية رقم ${answer.number}`,
  create_production:       (answer) => `سند الإنتاج رقم ${answer.number}`,
};

// What the database may say of a sending (public.what_became_of)
const FATES = ['saved', 'nothing', 'unknown'];

// name: the action that it was sent with · askWhatBecameOf(requestId): the database's what_became_of() → { was, answer }
// ! «saved» comes with what the action answered when it was done, and is believed with that alone. (Only what makes a paper is asked about: the database remembers a
//   definition, and what has nothing to say, in another form than it answers with.)
export async function fateOf(name, requestId, askWhatBecameOf) {
  const fate = await askWhatBecameOf(requestId);
  const isKnown = FATES.includes(fate?.was) && (fate.was !== 'saved' || isAnswerOfDone(name, fate.answer));
  if (!isKnown) {
    throw noAnswer(fate);
  }
  return fate;
}

// What tells one sending from another: the action and everything in it, but its request_id
const markOf = (name, { request_id: _id, ...values }) => hashOf([name, values]);

// storage: phone-memory.js, so closing the program in the middle changes nothing
// whose(): the id of the employee whose window this is (session.js), or null when that is not known (then every sending counts as his, as it
//   did before the list knew whose they are)
export function createUnanswered(storage, now = Date.now, whose = () => null) {
  // [{ name, mark, requestId, sentAt, by, isClosed }], everybody's. by: whose sending it is; one of the program before this says nothing ·
  // isClosed: the database said that it was not saved, and that closed its request: nothing goes with that id any more
  const readList = () => JSON.parse(storage.getItem(LIST_KEY) ?? '[]').filter(({ sentAt }) => now() - sentAt < FORGET_MS);
  // ! An empty list goes: the owner may have stopped the program while the last sending was on its way, and then nothing of ours stays on this phone
  // (takeProgramAway in program.js), nor is written there again when the refusal comes.
  const writeWithout = (requestIds, more = []) => {
    const list = [...readList().filter((sent) => !requestIds.includes(sent.requestId)), ...more];
    if (list.length === 0) {
      storage.removeItem(LIST_KEY);
    } else {
      storage.setItem(LIST_KEY, JSON.stringify(list));
    }
  };

  // Only a sending that is known to be somebody else's is not his
  const isHis = (sent, me) => me === null || sent.by === undefined || sent.by === null || sent.by === me;
  const readHis = () => readList().filter((sent) => isHis(sent, whose()));
  // Those of his that were asked about and not saved: settle() asks about all of them again before each sending like them
  const closedOf = (name) => readHis().filter((sent) => sent.name === name && sent.isClosed).map((sent) => sent.requestId);

  return {
    // → { mark, requestId }: the id to send it with, which is an old one when it was sent before without an answer
    async identify(name, values) {
      const mark = await markOf(name, values);
      const sameOne = readHis().find((sent) => sent.mark === mark && !sent.isClosed && isYoung(sent.sentAt, SAME_MS, now()));
      return { mark, requestId: sameOne?.requestId ?? values.request_id };
    },

    // Before sending: what became of the others like it that got no answer? askWhatBecameOf: as fateOf() takes it
    // → the names of those that were saved, each told once. e.g. ['الدفعة المقدمة رقم 3']
    async settle(name, requestId, askWhatBecameOf) {
      const others = NAMES[name] === undefined ? [] : readHis().filter((sent) => sent.name === name && sent.requestId !== requestId);
      const known = [];
      for (const other of others) {
        known.push({ other, ...await fateOf(name, other.requestId, askWhatBecameOf) });
      }
      const closed = known.filter(({ was }) => was === 'nothing').map(({ other }) => ({ ...other, isClosed: true }));
      writeWithout(known.filter(({ was }) => was !== 'unknown').map(({ other }) => other.requestId), closed);
      return known.filter(({ was }) => was === 'saved').map(({ answer }) => NAMES[name](answer));
    },

    // What became of ONE sending, asked for itself: a draft of which nothing is left can't be sent again, so nothing else would ever ask.
    // → { was: 'saved', 'nothing' or 'unknown' (see public.what_became_of), name: how he reads what was saved, or null: also for an action
    //   that has no name in NAMES }
    // e.g. { was: 'saved', name: 'طلب المبيعات رقم 12' }. What is told here is not told a second time by settle().
    // ! Asking claims the request for good (public.what_became_of writes its line): one that was not saved yet never will be. So it is
    //   asked only for a sending that can never go again: the pages decide that with isAskedAbout() of screens/draft-lines.js.
    async askAbout(name, requestId, askWhatBecameOf) {
      const { was, answer } = await fateOf(name, requestId, askWhatBecameOf);
      if (was !== 'unknown') {
        writeWithout([requestId]);
      }
      const isNamed = was === 'saved' && NAMES[name] !== undefined;
      return { was, name: isNamed ? NAMES[name](answer) : null };
    },

    // Sends it with send(), which ends well with the right answer alone (askDatabase in reading.js, addRow in connection.js). It stays written down
    // until the database has answered it, with what it made or with a refusal of its own: after that the next one like it is another one.
    // ! Whatever else comes proves nothing, a mistake of the program too: what he sent may be saved.
    // ! And the refusal after a restore speaks of this try alone. The one before it, which got no answer, may stand in the copy that came back: it
    //   stays written down, so the same thing typed anew carries its id, and another one like it asks about it first.
    async sendOnce(name, { mark, requestId }, send) {
      const isSentBefore = readHis().some((sent) => sent.requestId === requestId);
      writeWithout([requestId], [{ name, mark, requestId, sentAt: now(), by: whose() }]);
      try {
        const answer = await send();
        writeWithout([requestId, ...closedOf(name)]);
        return answer;
      } catch (error) {
        const isOfThisTryAlone = isSentBefore && error.reason === BEFORE_RESTORE;
        if (error.isRefusal && !isOfThisTryAlone) {
          writeWithout([requestId]);
        }
        throw error;
      }
    },
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
