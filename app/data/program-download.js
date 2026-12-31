// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/program-download.js — brings from the closed store what this phone does not have of a version of the program (data/program.js).
//
//  tools/publish.js puts there each file under its hash, the same files zipped in groups, and version.json, the list of them all: versionOf() in
//  tools/build.js.
//  Whatever has come is kept on the phone at once, in a place of its own, until the version stands there whole: who leaves in the middle goes on
//  from there the next time, and nothing comes twice.
//  ! A right answer may still carry something else than what was asked for, e.g. the page of a network that wants him to sign in first. The list is
//    known by its shape and each file by its hash; anything else is no answer of the store, and the version on the phone opens (entry.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. THE LIST OF A VERSION
//    2. WHAT TO ASK FOR
//    3. WHAT HAS COME
//    4. BRINGING
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';
import { isObject, noAnswer } from './errors.js';
import { hashOfBytes } from './hash.js';

// ──────────────────────────────────────────────────────────────────────
//  1. THE LIST OF A VERSION
// ──────────────────────────────────────────────────────────────────────
export const VERSION_FILE = 'version.json';

// Is this the list of a version, as tools/build.js writes it? { files: path → hash, sizes: path → bytes, pack: the hash that names the version }
function isVersion(came) {
  const hasParts = isObject(came) && isObject(came.files) && isObject(came.sizes) && typeof came.pack === 'string';
  const paths = hasParts ? Object.keys(came.files) : [];
  return paths.length > 0 && paths.every((path) => typeof came.files[path] === 'string' && Number.isInteger(came.sizes[path]));
}

// → what JSON wrote in this text, or undefined when it is no JSON
function readJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export async function newestVersion(connection) {
  const text = await (await connection.readProgramFile(VERSION_FILE)).text();
  const version = readJson(text);
  if (!isVersion(version)) {
    throw noAnswer(text);
  }
  return version;
}

// ──────────────────────────────────────────────────────────────────────
//  2. WHAT TO ASK FOR
// ──────────────────────────────────────────────────────────────────────
// What the store gives for one question is a load: { hash, bytes: so many come, paths: of the files in it, one after the other, isZipped }

const bytesOf = (loads) => loads.reduce((sum, { bytes }) => sum + bytes, 0);

const loadOfFile = ({ files, sizes }, path) => ({ hash: files[path], bytes: sizes[path], paths: [path], isZipped: false });

// ! An iPhone before 16.4 can't unzip, and a version from before there were groups may be published again: then every file comes alone.
function loadsOfGroups({ files, groups = [] }) {
  if (!('DecompressionStream' in window)) {
    return [];
  }
  const paths = Object.keys(files);
  return groups.map(({ hash, bytes, count }) => ({ hash, bytes, paths: paths.splice(0, count), isZipped: true }));
}

// The loads that bring the missing files: a whole group where that is less than its missing files one by one.
// → the smallest first: where the internet goes soon, as many as possible have come by then
function loadsFor(version, missing) {
  const waiting = new Set(missing);
  const loads = [];
  for (const group of loadsOfGroups(version)) {
    const alone = group.paths.filter((path) => waiting.has(path)).map((path) => loadOfFile(version, path));
    if (group.bytes < bytesOf(alone)) {
      loads.push(group);
      group.paths.forEach((path) => waiting.delete(path));
    }
  }
  loads.push(...[...waiting].map((path) => loadOfFile(version, path)));
  return loads.sort((one, other) => one.bytes - other.bytes);
}

// ──────────────────────────────────────────────────────────────────────
//  3. WHAT HAS COME
// ──────────────────────────────────────────────────────────────────────
const COMING = 'quartz-coming';                  // what came of a version that is not whole yet, each load under its hash
const placeOf = (hash) => `/coming/${hash}`;     // from the root: the login page and the program are at two addresses, and mean the same place
const KEPT_AT = 'x-kept-at';                     // of a load: when it came, by the phone's clock
const LONGEST_KEPT_MS = 24 * 60 * 60 * 1000;

// ! A phone without room for it goes on without: it holds what came in the memory, and the next time it comes once more.
async function keepLoad(hash, came) {
  try {
    const place = await caches.open(COMING);
    await place.put(placeOf(hash), new Response(came, { headers: { [KEPT_AT]: String(Date.now()) } }));
  } catch (error) {
    console.error(error);   // each browser has a name of its own for a full phone
  }
}

// This version stands on the phone whole: its loads go, and with them whatever came longer than a day ago, of a version that nobody ended.
// ! No more than that: another window may be bringing a newer one, or have been closed in the middle of it, and goes on from what has come.
export async function forgetLoadsOf({ files, groups = [] }) {
  if (!await caches.has(COMING)) {
    return;   // ! nothing could be kept: a full phone may refuse even an empty place, and the version stands there whole
  }
  const itsPlaces = [...Object.values(files), ...groups.map(({ hash }) => hash)].map(placeOf);
  const place = await caches.open(COMING);
  const isOver = async (load) => {
    const cameAt = Number((await place.match(load))?.headers.get(KEPT_AT));   // not a number when another window has just taken it away
    return itsPlaces.includes(new URL(load.url).pathname) || !isYoung(cameAt, LONGEST_KEPT_MS);
  };
  const loads = await place.keys();
  const areOver = await Promise.all(loads.map(isOver));
  await Promise.all(loads.filter((_load, index) => areOver[index]).map((load) => place.delete(load)));
}

// The program is taken off this phone.
export const forgetAllLoads = () => caches.delete(COMING);

// What the store holds under this hash, from the phone when it came before. ! Other bytes in its place would stay on the phone as the program: they
// are no answer.
async function readByHash(connection, hash) {
  const kept = await caches.match(placeOf(hash), { cacheName: COMING });
  if (kept !== undefined) {
    return kept.blob();
  }
  const came = await connection.readProgramFile(`files/${hash}`);
  if (await hashOfBytes(await came.arrayBuffer()) !== hash) {
    throw noAnswer(`other bytes than those of ${hash}`);
  }
  await keepLoad(hash, came);
  return came;
}

// ──────────────────────────────────────────────────────────────────────
//  4. BRINGING
// ──────────────────────────────────────────────────────────────────────
// came: a Blob. → [[path, its content], …], the files of this load
async function filesIn({ paths, isZipped }, came, { sizes }) {
  const all = isZipped ? await new Response(came.stream().pipeThrough(new DecompressionStream('gzip'))).blob() : came;
  let start = 0;
  return paths.map((path) => {
    const end = start + sizes[path];
    const content = all.slice(start, end);
    start = end;
    return [path, content];
  });
}

// Brings these files of a version. atOnce: so many loads side by side; onProgress gets how much is done, from 0 to 1. → Map of path → its content
// ! What fails keeps none of the others back: they are kept, and the next time only the missing ones are asked for.
export async function bringFiles(connection, version, missing, { atOnce, onProgress }) {
  const loads = loadsFor(version, missing);
  const allBytes = bytesOf(loads);
  const contents = new Map();
  let bytesHere = 0;
  onProgress(0);   // before the first of them has come: he reads what he waits for
  async function takeNext() {
    while (loads.length > 0) {
      const load = loads.shift();
      const files = await filesIn(load, await readByHash(connection, load.hash), version);
      files.forEach(([path, content]) => contents.set(path, content));
      bytesHere += load.bytes;
      onProgress(bytesHere / allBytes);
    }
  }
  const ends = await Promise.allSettled(Array.from({ length: atOnce }, takeNext));
  const failed = ends.find(({ status }) => status === 'rejected');
  if (failed !== undefined) {
    throw failed.reason;
  }
  return contents;
}

// ════════════════════════════ END OF FILE ════════════════════════════
