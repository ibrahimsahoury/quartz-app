// ══════════════════════════════════════════════════════════════════════
//  📄 service-worker.js — gives the program its files from the phone, opens it without internet, and shows the notifications that come
//  while it is closed.
//
//  Two kinds of files under the one address:
//    program/…   downloaded after signing in by app/data/program.js, and given from the phone only. Each version stands whole in a copy of
//                its own, and a window goes on with the one that it was opened from, also when another window has brought a newer one
//    the rest    the login page: from the internet first, so a new one shows at once; the last that came whole when there is no answer
//  ! No data of the factory is kept here. The one list that stays on the phone is a driver's own deliveries, without prices
//    (app/screens/delivery-data.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. PLACES
//    2. THE COPIES OF THE PROGRAM
//    3. THE COPY OF THE LOGIN PAGE
//    4. GIVING A FILE
//    5. NOTIFICATIONS
//    6. EVENTS
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. PLACES
// ──────────────────────────────────────────────────────────────────────
const LOGIN_COPY   = 'quartz-login';
const PROGRAM_COPY = 'quartz-program';    // how the name of every copy of the program begins: app/data/program.js makes them
const HOME         = self.registration.scope;
const LOGIN_LIST   = `${HOME}hashes.json`;    // the hash of every file of the login page: tools/build.js writes it
const PROGRAM      = `${HOME}program/`;
const VERSION_FILE = `${PROGRAM}version.json`;
const LOOK_NOTE    = `${HOME}look`;           // which look the app has on this phone: app/data/look.js writes it
const BADGE        = `${HOME}badge-96.png`;   // the small white bell in the top bar of an Android

// ──────────────────────────────────────────────────────────────────────
//  2. THE COPIES OF THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
// In the order they were made
const programCopies = async () => (await caches.keys()).filter((name) => name.startsWith(PROGRAM_COPY));

// The one that opens, as in app/data/program.js: the last that has its list. A copy without one was cut in the middle.
async function newestCopy() {
  const names = await programCopies();
  const lists = await Promise.all(names.map((name) => caches.match(VERSION_FILE, { cacheName: name })));
  return names.filter((_name, index) => lists[index] !== undefined).at(-1);
}

// The copy that a window was opened from stands in its address. → null in one that was opened before 2026-12-23
const copyInAddress = (address) => new URL(address).searchParams.get('copy');

// After an update: the versions before it, once no open window works with them.
async function removeOldCopies() {
  const names = await programCopies();
  const newest = await newestCopy();
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const inUse = windows.map(({ url }) => copyInAddress(url));
  const old = names.filter((name) => names.indexOf(name) < names.indexOf(newest) && !inUse.includes(name));
  await Promise.all(old.map((name) => caches.delete(name)));
}

// ──────────────────────────────────────────────────────────────────────
//  3. THE COPY OF THE LOGIN PAGE
// ──────────────────────────────────────────────────────────────────────
// Each file stands there under its hash, e.g. …/app/entry.js?3f2a…, so the files of a new login page come beside those of the one before it.
// The list of this copy, address → hash, is written last: from that moment on the new files are given, all of them at once.
// ! Until 2026-12-25 they stood there without a hash, as they came: a phone from before has them so until it was online once.
const LOGIN_LOCK = 'quartz.login-page';

const underHash = (address, hash) => `${address}?${hash}`;

// The address alone, and a page by its folder. e.g. …/7/index.html?x=1 → …/7/
function plainAddress(address) {
  const { origin, pathname } = new URL(address);
  return `${origin}${pathname.replace(/\/index\.html$/, '/')}`;
}

// As in app/data/hash.js, which this file can't import: not every browser has service workers that import
async function hashOf(answer) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await answer.arrayBuffer()));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// A file as it was published: the one of a phone from before when its bytes are the same, else from the internet, past the browser's cache.
// ! Whatever comes may be an older file (that cache and the servers on the way keep one for 10 minutes) or something else, e.g. the page of a
// network that wants him to sign in first. Only its bytes tell.
async function publishedFile(copies, address, hash) {
  const kept = await copies.match(address);
  if (kept !== undefined && await hashOf(kept.clone()) === hash) {
    return kept;
  }
  const came = await fetch(underHash(address, hash), { cache: 'no-store' });
  if (await hashOf(came.clone()) !== hash) {
    throw new Error(`Other bytes than those that were published: ${address}`);
  }
  return came;
}

// → path → hash. ! Something else in its place is no list: an empty one would take the whole copy away.
async function publishedList() {
  const answer = await fetch(LOGIN_LIST, { cache: 'no-store' });
  const list = await answer.json();
  if (!answer.ok || typeof list['./'] !== 'string') {
    throw new Error('The list of the login page did not come');
  }
  return list;
}

// page: the address that he opened, e.g. …/7/
async function keepPublished(page) {
  const published = await publishedList();
  const copies = await caches.open(LOGIN_COPY);
  const before = (await copies.keys()).map(({ url }) => url);

  // 1. Every file, and of the pages (their addresses end with /) this one and those that the phone has already
  const pages = [page, ...before].map(plainAddress);
  const wanted = Object.entries(published)
    .map(([path, hash]) => [new URL(path, HOME).href, hash])
    .filter(([address]) => !address.endsWith('/') || pages.includes(address));

  // 2. What is not there yet. ! The list comes last: one file that does not come, or finds no room, and the login page before it stays
  const missing = wanted.filter(([address, hash]) => !before.includes(underHash(address, hash)));
  await Promise.all(missing.map(async ([address, hash]) => copies.put(underHash(address, hash), await publishedFile(copies, address, hash))));
  await copies.put(LOGIN_LIST, new Response(JSON.stringify(Object.fromEntries(wanted))));

  // 3. The files of the ones before it go. What app/data/look.js keeps here stays: it has no hash, and the list does not name it
  const addresses = wanted.map(([address]) => address);
  const rightOnes = wanted.map(([address, hash]) => underHash(address, hash));
  const old = before.filter((address) => !rightOnes.includes(address) && (address.includes('?') || addresses.includes(plainAddress(address))));
  await Promise.all(old.map((address) => copies.delete(address)));
}

// One opening after the other: what the first has just written looks old to one that was given an older list.
// ! A browser without locks (Safari before 15.4, Firefox before 96) does it at once.
const inTurn = (work) => (self.navigator.locks === undefined ? work() : self.navigator.locks.request(LOGIN_LOCK, work));

// The first copy, while the service worker is installed. Where a list is already, the one before it is at work on the same copy.
async function keepFirst() {
  const copies = await caches.open(LOGIN_COPY);
  if (await copies.match(LOGIN_LIST) === undefined) {
    await keepPublished(HOME);
  }
}

// All of the login page or nothing: half of a new one with half of the old would open nothing without internet. So whatever stops this work, the
// login page before it stays, and the service worker goes on.
async function orStay(work) {
  try {
    await work();
  } catch (error) {
    console.error(error);
  }
}

// → what this phone has for an address of the login page, or undefined
async function keptLoginFile(address) {
  const copies = await caches.open(LOGIN_COPY);
  const list = await copies.match(LOGIN_LIST);
  const hashes = list === undefined ? {} : await list.json();
  return await copies.match(underHash(address, hashes[address])) ?? copies.match(address);
}

// ──────────────────────────────────────────────────────────────────────
//  4. GIVING A FILE
// ──────────────────────────────────────────────────────────────────────
// The few files that the program does not bring (the fonts) are open, and kept with the login page. copy: undefined on a new phone
async function fileFrom(copy, request) {
  const file = await caches.match(request, { cacheName: copy, ignoreSearch: true });
  return file ?? await caches.match(request, { ignoreSearch: true }) ?? fetch(request);
}

// A window of the program opens: from the newest copy, whose name goes into its address.
async function programPage(request) {
  const address = new URL(request.url);
  const newest = await newestCopy();
  if (newest !== undefined && copyInAddress(address) !== newest) {
    address.searchParams.set('copy', newest);
    return Response.redirect(address);
  }
  return fileFrom(newest, request);
}

// Anything that an open window asks for, later too: e.g. the library that makes a PDF
async function programFile(request, clientId) {
  const window = await self.clients.get(clientId);
  const copy = window === undefined ? null : copyInAddress(window.url);
  return fileFrom(copy ?? await newestCopy(), request);
}

async function loginFile(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const copy = await keptLoginFile(plainAddress(request.url));
    if (copy === undefined) {
      throw error;
    }
    return copy;
  }
}

// ──────────────────────────────────────────────────────────────────────
//  5. NOTIFICATIONS
// ──────────────────────────────────────────────────────────────────────
// The picture of the app on this phone; without it a phone shows its own bell
async function iconHere() {
  const note = await caches.match(LOOK_NOTE);
  return note === undefined ? undefined : `${HOME}${await note.text()}/icon-192.png`;
}

// message: as supabase/functions/push/actions.ts writes it. A newer iPhone reads it and shows it without asking this file.
// ! every message must show something: a browser stops the messages of a program that shows nothing
async function showMessage({ notification: { title, navigate, ...rest } }) {
  const icon = await iconHere();
  await self.registration.showNotification(title, { ...rest, renotify: true, icon, badge: BADGE, data: { address: navigate } });
}

// Goes to the address in the program that is open on this phone, or opens it there.
async function openProgram(address) {
  const windows = await self.clients.matchAll({ type: 'window' });
  const program = windows.find(({ url }) => url.startsWith(PROGRAM));
  if (program === undefined) {
    await self.clients.openWindow(address);
    return;
  }
  await program.focus();
  // ! only what stands after the # changes: with another address the program would load anew
  await program.navigate(`${program.url.split('#')[0]}${new URL(address).hash}`);
}

// ──────────────────────────────────────────────────────────────────────
//  6. EVENTS
// ──────────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  self.skipWaiting();
  // ! it waits for no turn: a phone on which no service worker was installed can't open the program (app/entry.js)
  event.waitUntil(orStay(keepFirst));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) {
    return;   // the database
  }
  const isProgram = request.url.startsWith(PROGRAM);
  if (request.mode === 'navigate') {
    event.respondWith(isProgram ? programPage(request) : loginFile(request));
    event.waitUntil(isProgram ? removeOldCopies() : orStay(() => inTurn(() => keepPublished(request.url))));
  } else {
    event.respondWith(isProgram ? programFile(request, event.clientId) : loginFile(request));
  }
});
self.addEventListener('push', (event) => event.waitUntil(showMessage(event.data.json())));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openProgram(event.notification.data.address));
});

// ════════════════════════════ END OF FILE ════════════════════════════
