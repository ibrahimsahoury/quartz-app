// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/program.js — downloads the program to the phone after signing in, and brings only what changed later.
//
//  tools/publish.js puts in the closed store each file under its hash, and version.json: { files: { 'app/main.js': its hash, … } }.
//  Here they are kept under program/…, where shell/service-worker.js gives them from.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. WHAT IS ON THE PHONE
//    2. DOWNLOADING
//    3. TAKING IT AWAY
// ══════════════════════════════════════════════════════════════════════
import { removeAllFromPhone } from './phone-store.js';

// ──────────────────────────────────────────────────────────────────────
//  1. WHAT IS ON THE PHONE
// ──────────────────────────────────────────────────────────────────────
const PROGRAM_COPY = 'quartz-program';        // shell/service-worker.js gives the files from here
export const LOGIN_COPY = 'quartz-login';     // and those of the login page from here: it fills this one itself
const VERSION_FILE = 'version.json';

// The address that everybody is given: the login page. Every page tells how far above itself it is (data-home)
export const HOME = new URL(document.documentElement.dataset.home, document.baseURI).href;
export const PROGRAM_PAGE = `${HOME}program/app/index.html`;

const addressOf = (path) => `${HOME}program/${path}`;

// The version that is whole on this phone, or null
export async function keptVersion() {
  const copies = await caches.open(PROGRAM_COPY);
  const kept = await copies.match(addressOf(VERSION_FILE));
  return kept === undefined ? null : kept.json();
}

// ──────────────────────────────────────────────────────────────────────
//  2. DOWNLOADING
// ──────────────────────────────────────────────────────────────────────
const FILES_AT_ONCE = 8;
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png',
};

export async function newestVersion(connection) {
  return JSON.parse(await (await connection.readProgramFile(VERSION_FILE)).text());
}

// From this many changed files, the pack (every file in one, zipped) arrives sooner than one file after the other.
const FEWEST_FOR_PACK = 40;

// Every file from the one pack: its bytes are the files one after the other, in the order of version.sizes.
// → Map of path → its content
async function downloadPack(connection, version) {
  const zipped = await connection.readProgramFile(`files/${version.pack}`);
  const all = await new Response(zipped.stream().pipeThrough(new DecompressionStream('gzip'))).blob();
  const contents = new Map();
  let start = 0;
  for (const [path, size] of Object.entries(version.sizes)) {
    contents.set(path, all.slice(start, start + size));
    start += size;
  }
  return contents;
}

// → Map of path → its content. onProgress gets how much is done, from 0 to 1.
async function downloadOneByOne(connection, files, onProgress) {
  const contents = new Map();
  const waiting = [...files];
  async function takeNext() {
    while (waiting.length > 0) {
      const [path, hash] = waiting.shift();
      contents.set(path, await connection.readProgramFile(`files/${hash}`));
      onProgress(contents.size / files.length);
    }
  }
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, takeNext));
  return contents;
}

// Brings the files of this version that the phone does not have.
export async function keepVersion(connection, version, onProgress) {
  // 1. Download everything first: when the internet stops, the version before it stays whole
  const keptFiles = (await keptVersion())?.files ?? {};
  const changed = Object.entries(version.files).filter(([path, hash]) => keptFiles[path] !== hash);
  const isPackBetter = changed.length >= FEWEST_FOR_PACK && 'DecompressionStream' in window;   // an iPhone before 16.4 does not have it
  if (isPackBetter) {
    onProgress(null);   // one file: nobody tells how much of it arrived
  }
  const contents = isPackBetter ? await downloadPack(connection, version) : await downloadOneByOne(connection, changed, onProgress);

  // 2. Write it. The list is taken away first and comes back last, so a version that is half written is never opened
  const copies = await caches.open(PROGRAM_COPY);
  await copies.delete(addressOf(VERSION_FILE));
  for (const [path, content] of contents) {
    const type = TYPES[path.split('.').at(-1)];
    await copies.put(addressOf(path), new Response(content, { headers: { 'content-type': type } }));
  }
  const oldPaths = Object.keys(keptFiles).filter((path) => !(path in version.files));
  await Promise.all(oldPaths.map((path) => copies.delete(addressOf(path))));
  await copies.put(addressOf(VERSION_FILE), new Response(JSON.stringify(version)));
}

// ──────────────────────────────────────────────────────────────────────
//  3. TAKING IT AWAY
// ──────────────────────────────────────────────────────────────────────
const OUR_KEYS  = 'quartz.';   // how each of ours begins: other programs of this address have theirs in the same place
const TAKEN_KEY = 'quartz.program-taken';

// What belongs to the phone and stays: the secret that the owner approved it by, how he signs in, what he answered about notifications, and
// the name and the picture of the app. The session ends by signing out, right after.
const KEYS_OF_PHONE = ['quartz.device', 'quartz.session', 'quartz.passkey', 'quartz.passkey-phone', 'quartz.passkey-asked', 'quartz.push', 'quartz.look'];

// The owner stopped the program for everybody: it goes from this phone, with all the work on it.
// ! What was not sent yet is lost: the owner wants it so.
export async function takeProgramAway() {
  await caches.delete(PROGRAM_COPY);
  await removeAllFromPhone();
  const keysOfWork = Object.keys(localStorage).filter((key) => key.startsWith(OUR_KEYS) && !KEYS_OF_PHONE.includes(key));
  keysOfWork.forEach((key) => localStorage.removeItem(key));
  localStorage.setItem(TAKEN_KEY, 'yes');
}

export const isTakenAway = () => localStorage.getItem(TAKEN_KEY) !== null;
export const letProgramBack = () => localStorage.removeItem(TAKEN_KEY);

// ════════════════════════════ END OF FILE ════════════════════════════
