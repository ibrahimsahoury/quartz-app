// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/phone-memory.js — the one door to the small memory of this phone (localStorage): who is signed in, drafts, choices.
//
//  ! It can be full: all programs of one address share its 5 MB. What finds no room is kept in this window until the program is closed, so the work
//    goes on. setItem() says so with false, for whoever promised that something is kept (ui/drafts.js).
//  Work that must survive, with its photos, is in data/phone-store.js.
// ══════════════════════════════════════════════════════════════════════
const NO_ROOM = 'QuotaExceededError';

const withoutRoom = new Map();   // key → the text that the phone had no room for

export const phoneMemory = {
  getItem: (key) => withoutRoom.get(key) ?? localStorage.getItem(key),   // null when there is none

  // → is it on the phone? When it is not, what stood there before still is.
  setItem(key, text) {
    try {
      localStorage.setItem(key, text);
    } catch (error) {
      if (error.name !== NO_ROOM) {
        throw error;
      }
      withoutRoom.set(key, text);
      return false;
    }
    withoutRoom.delete(key);
    return true;
  },

  removeItem(key) {
    withoutRoom.delete(key);
    localStorage.removeItem(key);
  },

  keys: () => [...new Set([...Object.keys(localStorage), ...withoutRoom.keys()])],
};

// ════════════════════════════ END OF FILE ════════════════════════════
