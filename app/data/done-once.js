// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/done-once.js — a change is done once, also when its answer gets lost and he presses again.
//
//  e.g. «إرجاع للتحميل» is done, the internet stops before the answer, and he presses again. Each change carries a number, and until an answer comes
//  every press on what he sees carries the same one: the database knows it already (supabase/migrations/…1700_done_once.sql), and he reads that it is
//  done. Without the number he would read that «another phone» changed the invoice, which was he himself.
//  When he changes something in his form before he presses again, he reads that his first try was saved, and that this one was not.
//
//  What makes something new has no version that he saw: there the number belongs to its window (request_id, unanswered.js).
// ══════════════════════════════════════════════════════════════════════
import { DONE_BEFORE } from './errors.js';
import { hashOf } from './hash.js';

const SEEN     = 'seen_';                      // e.g. seen_version, seen_step_id: how it was when he saw it
const ONE_WAYS = ['bring_back_', 'decide_'];   // e.g. bring_back_order, decide_device: a second time there is nothing left to bring back

// Does it change something that he saw? values: of a database function; the id of what it changes comes first
export const isChange = (name, values) =>
  ONE_WAYS.some((beginning) => name.startsWith(beginning)) || Object.keys(values).some((key) => key.startsWith(SEEN));

// e.g. ('update_order', { order_id: 7, seen_version: 3, order_notes: 'x' }) → '["update_order",7,["seen_version",3]]'
const pressedOn = (name, values) =>
  JSON.stringify([name, Object.values(values)[0], ...Object.entries(values).filter(([key]) => key.startsWith(SEEN))]);

export function createDoneOnce() {
  const numbers = new Map();   // what he pressed on → the number of that change, until its answer comes

  // send({ number, mark }): asks the database. mark: tells one content from another under the same number
  return async function doOnce(name, values, send) {
    const pressed = pressedOn(name, values);
    const number = numbers.get(pressed) ?? crypto.randomUUID();
    numbers.set(pressed, number);
    try {
      await send({ number, mark: await hashOf([name, values]) });
    } catch (error) {
      if (!error.isRefusal) {
        throw error;   // done or not, nobody knows: the next press asks with the same number
      }
      if (error.reason !== DONE_BEFORE) {
        numbers.delete(pressed);
        throw error;
      }
    }
    numbers.delete(pressed);
  };
}

// ════════════════════════════ END OF FILE ════════════════════════════
