// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/photo-addresses.js — the address of a photo, kept for as long as it works: so the phone doesn't fetch the photo again.
//
//  The server gives a photo an address that works for an hour (connection.js). A page that shows the same photo once more is given the
//  address that is kept, and the phone shows the photo that it has. It belongs to what the pages read before (memory.js), which makes
//  it, hands it to the pages' connections, and forgets it with everything else.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE ADDRESSES
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE ADDRESSES
// ──────────────────────────────────────────────────────────────────────
const PHOTO_ADDRESS_MS = 50 * 60 * 1000;     // the address of a photo works for an hour (connection.js)

// connection: the program's · now: the phone's clock
export function createPhotoAddresses({ connection, now }) {
  const kept = new Map();   // path → { address, askedAt }

  // Is the address of this photo kept, and does it still work?
  const isKnown = (path) => kept.has(path) && isYoung(kept.get(path).askedAt, PHOTO_ADDRESS_MS, now());

  // A photo keeps its address for as long as that works, so the phone doesn't fetch the photo again. → Map of path → address
  async function addressesOf(paths) {
    const askedAt = now();
    const missing = paths.filter((path) => !isKnown(path));
    for (const [path, address] of await connection.photoAddresses(missing)) {
      kept.set(path, { address, askedAt });
    }
    return new Map(paths.filter((path) => kept.has(path)).map((path) => [path, kept.get(path).address]));
  }

  // A photo that could not be loaded (ui/lost-photo.js): the address that is kept for it may have died before its time. The server is
  // asked for another one, and only its answer changes what is kept: the page that is opened next is given the address that works,
  // and asks for nothing. ! Without internet the question fails and the kept address stays: the photo did not load for that same
  //   reason, and a page that opens from what the phone kept needs the address.
  // → the new address, or null: the server has no such photo
  async function freshAddress(path) {
    const askedAt = now();
    const asked = new Map(await connection.photoAddresses([path]));
    const address = asked.get(path) ?? null;
    if (address === null) {
      kept.delete(path);
    } else {
      kept.set(path, { address, askedAt });
    }
    return address;
  }

  // Somebody else signs in, or his permissions changed.
  const forget = () => kept.clear();

  return { isKnown, addressesOf, freshAddress, forget };
}

// ════════════════════════════ END OF FILE ════════════════════════════
