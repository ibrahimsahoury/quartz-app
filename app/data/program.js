// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/program.js — the program on this phone: which version stands there, putting a newer one in place, and taking it all away.
//
//  Each version stands whole in a copy of its own, under program/…, where shell/service-worker.js gives its files from. What the phone does not
//  have comes from the closed store (data/program-download.js), after signing in (app/entry.js) and behind his work (screens/new-version.js).
//  An update is written beside the version that is there: whatever stops it in the middle, that one is whole and opens.
//  ! Two windows of one phone may bring two versions at the same time: the last copy is the one that opens, so one window at a time puts its
//    version in place, and only while it is still the one to keep (isStillWanted).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT IS ON THE PHONE
//    2. PUTTING A VERSION IN PLACE
//    3. TAKING IT AWAY
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';
import { ActionError } from './errors.js';
import { hashOfBytes } from './hash.js';
import { phoneMemory } from './phone-memory.js';
import { ifPossible, removeAllFromPhone } from './phone-store.js';
import { bringFiles, forgetAllLoads, forgetLoadsOf, newestVersion, VERSION_FILE } from './program-download.js';

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT IS ON THE PHONE
// ──────────────────────────────────────────────────────────────────────
const PROGRAM_COPY = 'quartz-program';        // how the name of every copy begins: newName()
export const LOGIN_COPY = 'quartz-login';     // the files of the login page: shell/service-worker.js fills this one itself

// The address that everybody is given: the login page. Every page tells how far above itself it is (data-home)
export const HOME = new URL(document.documentElement.dataset.home, document.baseURI).href;
export const PROGRAM_PAGE = `${HOME}program/app/index.html`;

const addressOf = (path) => `${HOME}program/${path}`;

// In the order they were made
const programCopies = async () => (await caches.keys()).filter((name) => name.startsWith(PROGRAM_COPY));

// Its list is written last: a copy without one was cut in the middle, and nobody opens it. → { copy, files, … } or null
async function versionIn(copy) {
  const list = await caches.match(addressOf(VERSION_FILE), { cacheName: copy });
  return list === undefined ? null : { ...await list.json(), copy };
}

// The version of this phone: the last one that is whole, as in shell/service-worker.js. null on a new phone
export async function keptVersion() {
  const versions = await Promise.all((await programCopies()).map(versionIn));
  return versions.filter((version) => version !== null).at(-1) ?? null;
}

// ──────────────────────────────────────────────────────────────────────
//  2. PUTTING A VERSION IN PLACE
// ──────────────────────────────────────────────────────────────────────
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png',
};

// The files of this version that the phone has already. → Map of path → its answer
// ! Compared too: until 2026-12-25 a file was kept as it came, and other bytes would go along from version to version.
async function filesOnPhone(version) {
  const kept = await keptVersion();
  const samePaths = Object.keys(version.files).filter((path) => kept?.files[path] === version.files[path]);
  const found = new Map();
  await Promise.all(samePaths.map(async (path) => {
    const answer = await caches.match(addressOf(path), { cacheName: kept.copy });
    if (answer !== undefined && await hashOfBytes(await answer.clone().arrayBuffer()) === version.files[path]) {
      found.set(path, answer);
    }
  }));
  return found;
}

const answerOf = (path, content) => new Response(content, { headers: { 'content-type': TYPES[path.split('.').at(-1)] } });

// What an update left that was cut in the middle, by a closed page or a phone that went off: nobody opens it, and it takes room.
async function removeCutCopies() {
  const copies = await programCopies();
  const versions = await Promise.all(copies.map(versionIn));
  const cutCopies = copies.filter((_name, index) => versions[index] === null);
  await Promise.all(cutCopies.map((name) => caches.delete(name)));
}

const FULL_KEY     = 'quartz.no-room';   // of this window: { pack, at }, the last version that the phone had no room for
const TRY_AGAIN_MS = 10 * 60 * 1000;

function noteNoRoom({ pack }) {
  try {
    sessionStorage.setItem(FULL_KEY, JSON.stringify({ pack, at: Date.now() }));
  } catch (error) {
    console.error(error);   // no room for that either: it is tried again sooner
  }
}

// Did it find no room a moment ago, on the login page or here? Then he works for a while with the version that he has.
export function hasJustFoundNoRoom({ pack }) {
  const last = JSON.parse(sessionStorage.getItem(FULL_KEY));
  return last !== null && last.pack === pack && isYoung(last.at, TRY_AGAIN_MS);
}

const NO_ROOM_TEXT = 'مساحة التخزين في هذا الجهاز ممتلئة، فلا مكان للبرنامج. احذف من الجهاز ما لا تحتاجه، ثم حاول مرة أخرى.';

// → a name that no copy has, e.g. 'quartz-program-1766480000000', the moment it was made.
// ! That moment alone is not enough: a phone's clock may be set back. The new version would be written over one that works, and when the phone is
// full, that one would be deleted with it.
async function newName() {
  const taken = await caches.keys();
  let moment = Date.now();
  while (taken.includes(`${PROGRAM_COPY}-${moment}`)) {
    moment += 1;
  }
  return `${PROGRAM_COPY}-${moment}`;
}

// Writes a version in a copy of its own. ! Its list comes last: from that moment on it is the one that opens.
async function writeCopy(version, files) {
  const name = await newName();
  try {
    const copy = await caches.open(name);
    await Promise.all([...files].map(([path, answer]) => copy.put(addressOf(path), answer)));
    await copy.put(addressOf(VERSION_FILE), new Response(JSON.stringify(version)));
  } catch (error) {
    console.error(error);   // each browser has a name of its own for a full phone
    await caches.delete(name);
    noteNoRoom(version);
    throw new ActionError(NO_ROOM_TEXT, false, 'no_room');
  }
}

const PLACE_LOCK = 'quartz.program';   // every window of this phone waits for the same lock; other programs of this address have names of their own

// Does the work while no other window of this phone does the same.
// ! A browser without locks (Safari before 15.4, Firefox before 96) does it at once: it looks again before it writes, all the same.
const oneWindowAtATime = (work) => (navigator.locks === undefined ? work() : navigator.locks.request(PLACE_LOCK, work));

// The files of this version have come: is it still the one to keep? before: what the phone kept when the store was asked for it.
// Another window may have kept one meanwhile, and which of the two is the newest only the store can tell: not which of them came last, nor
// the phone's clock. When the store does not answer, the one of the other window stays.
async function isStillWanted(connection, version, before) {
  const kept = await keptVersion();
  if (kept?.copy === before?.copy) {
    return true;
  }
  if (kept?.pack === version.pack) {
    return false;   // both windows brought the same one
  }
  try {
    return (await newestVersion(connection)).pack === version.pack;
  } catch (error) {
    const isOtherThere = kept !== null;   // it is not when the program was taken off this phone meanwhile
    if (error instanceof ActionError && isOtherThere) {
      return false;
    }
    throw error;
  }
}

// Brings the files of this version that the phone does not have, and makes it the one that opens.
async function putInPlace(connection, version, before, howToBring) {
  // 1. What is not on the phone is downloaded
  const found = await filesOnPhone(version);
  const missing = Object.keys(version.files).filter((path) => !found.has(path));
  const contents = await bringFiles(connection, version, missing, howToBring);
  const downloaded = [...contents].map(([path, content]) => [path, answerOf(path, content)]);

  // 2. The new version beside the one before it, which goes when no window works with it any more (shell/service-worker.js)
  await oneWindowAtATime(async () => {
    if (!await isStillWanted(connection, version, before)) {
      return;
    }
    await removeCutCopies();   // ! here only: what another window is writing just now looks like one
    await writeCopy(version, new Map([...found, ...downloaded]));
    // ! until 2026-12-23 a phone had one copy, by this name alone, and its service worker looks there first: so it goes at once
    await caches.delete(PROGRAM_COPY);
  });
  await forgetLoadsOf(version);
}

// before: keptVersion() from before the store was asked which version is the newest · howToBring: { atOnce, onProgress } of bringFiles()
// The reason of the error is 'no_room' when the phone is full: the version before it is still there.
// ! There is nothing to do when the phone keeps this version now. That it did so `before` tells nothing: another window may have brought one since
//   that is withdrawn by now, and that one went on opening (note 437).
// ! The owner may stop the program for everybody while this window brings a version: what came after that goes too.
export async function keepVersion(connection, version, before, howToBring) {
  const wasTakenAway = isTakenAway();   // on a phone where the owner signed in while it is stopped
  const kept = await keptVersion();
  if (kept?.pack === version.pack) {
    return;
  }
  try {
    await putInPlace(connection, version, before, howToBring);
  } finally {
    if (isTakenAway() && !wasTakenAway) {
      await takeFilesAway();
    }
  }
}

// ──────────────────────────────────────────────────────────────────────
//  3. TAKING IT AWAY
// ──────────────────────────────────────────────────────────────────────
const OUR_KEYS      = 'quartz.';   // how each of ours begins: other programs of this address have theirs in the same place
const TAKEN_KEY     = 'quartz.program-taken';
const LAST_STOP_KEY = 'quartz.last-stop';   // the last stop that this phone knows of, as the database writes it; 'null' before the first one

// What belongs to the phone and to whoever is signed in, and stays: the secret that the owner approved it by, how he signs in, his locked
// screen, what he answered about notifications, and the name and the picture of the app. What is his goes by signing out.
const KEYS_THAT_STAY = ['quartz.device', 'quartz.session', 'quartz.pin-check', 'quartz.passkey', 'quartz.passkey-phone', 'quartz.passkey-asked',
  'quartz.push', 'quartz.look', TAKEN_KEY];

// All the work on this phone. ! What was not sent yet is lost: the owner wants it so, whenever he stops the program for everybody.
async function takeWorkAway() {
  await ifPossible(removeAllFromPhone());   // whatever the phone does, he goes on
  const keysOfWork = phoneMemory.keys().filter((key) => key.startsWith(OUR_KEYS) && !KEYS_THAT_STAY.includes(key));
  keysOfWork.forEach((key) => phoneMemory.removeItem(key));
}

// Every version on this phone, and what has come of one that is not whole yet
async function takeFilesAway() {
  await Promise.all((await programCopies()).map((name) => caches.delete(name)));
  await forgetAllLoads();
}

// The program is stopped: it goes from this phone, with all the work on it. Signing out comes right after.
export async function takeProgramAway() {
  phoneMemory.setItem(TAKEN_KEY, 'yes');   // ! first: a window that is bringing a version looks for it when it has ended (keepVersion)
  await takeFilesAway();
  await takeWorkAway();
}

// A phone that was off or without internet while the program was stopped learns of it when he signs in again: then the work goes too.
// Not on a phone of the owner's: the program was never stopped for him.
// account: connection.readAccount()'s answer, or without internet the one remembered, which may be older than `last_stopped_at`
export async function forgetWorkBeforeStop({ is_owner: isOwner, last_stopped_at: lastStoppedAt }) {
  if (isOwner || lastStoppedAt === undefined) {
    return;
  }
  const lastStop = String(lastStoppedAt);
  const knownStop = phoneMemory.getItem(LAST_STOP_KEY);   // null on a new phone
  if (knownStop !== null && knownStop !== lastStop) {
    await takeWorkAway();
  }
  phoneMemory.setItem(LAST_STOP_KEY, lastStop);
}

export const isTakenAway = () => phoneMemory.getItem(TAKEN_KEY) !== null;
export const letProgramBack = () => phoneMemory.removeItem(TAKEN_KEY);

// ════════════════════════════ END OF FILE ════════════════════════════
