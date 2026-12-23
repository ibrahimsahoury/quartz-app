// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/phone-store.js — a small cupboard on this phone for what must survive without internet: deliveries and their photos.
//  Values go in and out as they are, photos (Blob) too. ! Nothing with a price is put here.
// ══════════════════════════════════════════════════════════════════════
const DATABASE = 'quartz-phone';
const SHELF    = 'kept';

const finished = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

let opening = null;

function openStore() {
  if (opening === null) {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(SHELF);
    opening = finished(request);
  }
  return opening;
}

async function shelf(mode) {
  const database = await openStore();
  return database.transaction(SHELF, mode).objectStore(SHELF);
}

export const putOnPhone = async (key, value) => finished((await shelf('readwrite')).put(value, key));
export const readFromPhone = async (key) => finished((await shelf('readonly')).get(key));   // undefined when it is not there
export const removeFromPhone = async (key) => finished((await shelf('readwrite')).delete(key));

export const removeAllFromPhone = async () => finished((await shelf('readwrite')).clear());

// Everything whose key begins so. e.g. 'outbox.' → [value, …]
export const readAllFromPhone = async (beginning) =>
  finished((await shelf('readonly')).getAll(IDBKeyRange.bound(beginning, `${beginning}\uffff`)));

// ════════════════════════════ END OF FILE ════════════════════════════
