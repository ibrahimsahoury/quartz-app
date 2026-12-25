// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/opened-page.js — what ui/pages.js keeps about the page that stands at an address, and how a page that reads by itself
//  is read.
// ══════════════════════════════════════════════════════════════════════
import { todayText } from './text.js';

// For a page that reads by itself, e.g. the login page and the list of deliveries. Its answers are those of a connection of data/memory.js.
async function readPlainly(load) {
  const take = await load();
  const readAt = Date.now();
  return { take, isOther: async () => false, readAt: () => readAt };
}
export const READS_BY_ITSELF = { read: readPlainly, readTrue: readPlainly };

const EMPTY = { reading: null, day: '', failure: null, old: null, isAfterHisSave: false, visit: null };

// → the page that stands at `address` from now on (its keys: `opened` in ui/pages.js). { page, connection, isTyped }: what findPage found.
// before: what stands at this address already, or undefined: it stays there, and his tabs go on working, until the new answer is put in place
export function openedPageAt(address, { page, connection = READS_BY_ITSELF, isTyped }, before = EMPTY) {
  const [, recordId] = address.split('/');
  const one = {
    ...before, address, page, connection, isCompared: connection !== READS_BY_ITSELF && !isTyped, isTyped: isTyped === true,
    opensAgain: false, doubts: 0, settled: null,
  };
  // bound: the connection of this load alone (memory.js), or undefined for a page that reads by itself
  one.load = async (bound) => {
    const day = todayText();
    const take = await page.load?.(recordId, bound);
    return () => {
      one.day = day;
      take?.();
    };
  };
  return one;
}

// ════════════════════════════ END OF FILE ════════════════════════════
