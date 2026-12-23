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
//    3. GIVING A FILE
//    4. NOTIFICATIONS
//    5. EVENTS
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. PLACES
// ──────────────────────────────────────────────────────────────────────
const LOGIN_COPY   = 'quartz-login';
const PROGRAM_COPY = 'quartz-program';    // how the name of every copy of the program begins: app/data/program.js makes them
const HOME         = self.registration.scope;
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
//  3. GIVING A FILE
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
    const copies = await caches.open(LOGIN_COPY);
    const copy = await copies.match(request.url === HOME ? `${HOME}index.html` : request, { ignoreSearch: true });
    if (copy === undefined) {
      throw error;
    }
    return copy;
  }
}

// All of the login page or nothing: half of a new one with half of the old would open nothing without internet. When it does not come
// whole, or the phone is full, the one before it stays. page: the address that he opened, e.g. …/7/
async function keepLoginPage(page) {
  try {
    const files = await (await fetch('files.json', { cache: 'no-store' })).json();
    const copies = await caches.open(LOGIN_COPY);
    await copies.addAll([page, ...files]);
  } catch (error) {
    console.error(error);
  }
}

// ──────────────────────────────────────────────────────────────────────
//  4. NOTIFICATIONS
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
//  5. EVENTS
// ──────────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(keepLoginPage(HOME));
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
    event.waitUntil(isProgram ? removeOldCopies() : keepLoginPage(request.url));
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
