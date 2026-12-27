// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/phone-store.js — a small cupboard on this phone for what must survive without internet: deliveries and their photos.
//  Values go in and out as they are, photos (Blob) too. ! Nothing with a price is put here.
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from './connection.js';

const DATABASE = 'quartz-phone';
const SHELF    = 'kept';

const finished = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

let opening = null;
const openAgainNextTime = () => { opening = null; };

function openStore() {
  if (opening === null) {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(SHELF);
    opening = finished(request);
    // a full phone may not open it, and an iPhone may close it by itself after a time in the background
    opening.then((database) => { database.onclose = openAgainNextTime; }, openAgainNextTime);
  }
  return opening;
}

async function shelf(mode) {
  const database = await openStore();
  return database.transaction(SHELF, mode).objectStore(SHELF);
}

export const NOT_KEPT = 'not_kept';   // the reason of the error when the phone could not write or delete something
const NOT_KEPT_TEXT = 'لم يُحفظ على الهاتف، فقد تكون ذاكرته ممتلئة. احذف منه بعض الصور أو الملفات دون أن تغلق البرنامج، ثم حاول مرة أخرى.';

// ! A full phone accepts what is written and throws it away after that: it is on the phone only when its whole transaction is complete.
const completed = (transaction) => new Promise((resolve, reject) => {
  transaction.oncomplete = () => resolve();
  transaction.onabort = () => reject(transaction.error);   // comes after an error too
});

async function change(work) {
  try {
    const place = await shelf('readwrite');
    work(place);
    await completed(place.transaction);
  } catch (error) {
    console.error(error);
    throw new ActionError(NOT_KEPT_TEXT, false, NOT_KEPT);
  }
}

export const putOnPhone = (key, value) => change((place) => place.put(value, key));
export const removeFromPhone = (key) => change((place) => place.delete(key));
// Only when isMeant() says of what is kept there now that it is still the one to go. Read and deleted in ONE transaction, as in changeOnPhone().
export const removeFromPhoneIf = (key, isMeant) => change((place) => {
  const reading = place.get(key);
  reading.onsuccess = () => {
    if (isMeant(reading.result)) {
      place.delete(key);
    }
  };
});
export const removeAllFromPhone = () => change((place) => place.clear());

// Reads what is kept under the key and writes what newValueOf makes of it, both in ONE transaction: the phone lets nobody write between the
// two, so what another page has written meanwhile is never replaced by an older value. first: what newValueOf gets where nothing is kept yet;
// without it nothing is written then.
// ! A phone that can not read it throws NOT_KEPT as one that can not write it: the transaction ends with the failed question.
// e.g. await changeOnPhone('deliveries.7', (list) => ({ ...list, invoices: [] }))
export const changeOnPhone = (key, newValueOf, first) => change((place) => {
  const reading = place.get(key);
  reading.onsuccess = () => {
    const kept = reading.result ?? first;
    if (kept !== undefined) {
      place.put(newValueOf(kept), key);
    }
  };
});

// Puts a value where another window of the program may have put a newer one meanwhile: that is looked at and the value written in ONE transaction,
// as above. isOlder(value, kept): is the value the older one? Then nothing is written. → the one that stands there in the end
// e.g. await putUnlessOlder('asked', moment, isBeforeRestore)
export async function putUnlessOlder(key, value, isOlder) {
  let standing = value;
  await change((place) => {
    const reading = place.get(key);
    reading.onsuccess = () => {
      if (reading.result !== undefined && isOlder(value, reading.result)) {
        standing = reading.result;
      } else {
        place.put(value, key);
      }
    };
  });
  return standing;
}

// Changes what belongs together, by all that stands there: read, looked at and written in ONE transaction, as above. work(place, values): values:
// what is kept under these keys, in their order, undefined where nothing is; place.put(value, key) and place.delete(key) change it. → what work() gave
// e.g. await changeTogether(['deliveries.7', 'asked'], (place, [list, asked]) => { … })
export async function changeTogether(keys, work) {
  let result;
  await change((place) => {
    const readings = keys.map((key) => place.get(key));
    // ! the phone answers them in the order in which they were asked: with the last one all are there
    readings.at(-1).onsuccess = () => { result = work(place, readings.map((reading) => reading.result)); };
  });
  return result;
}

// For what he does not need now: the work goes on when the phone can't do it. → what came of it, or undefined: the phone could not
// e.g. await ifPossible(removeFromPhone(key))
export async function ifPossible(changing) {
  try {
    return await changing;
  } catch (error) {
    if (error.reason !== NOT_KEPT) {
      throw error;
    }
    return undefined;
  }
}

export const readFromPhone = async (key) => finished((await shelf('readonly')).get(key));   // undefined when it is not there

// Everything whose key begins so. e.g. 'outbox.' → [value, …]
export const readAllFromPhone = async (beginning) =>
  finished((await shelf('readonly')).getAll(IDBKeyRange.bound(beginning, `${beginning}\uffff`)));

// ════════════════════════════ END OF FILE ════════════════════════════
