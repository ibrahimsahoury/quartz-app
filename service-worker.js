// ══════════════════════════════════════════════════════════════════════
//  📄 service-worker.js — gives the program its files from the phone, opens it without internet, and shows the notifications that come
//  while it is closed.
//
//  Two kinds of files under the one address:
//    program/…   downloaded after signing in by app/data/program.js, and given from the phone only
//    the rest    the login page: from the internet first, so a new one shows at once; the last copy when there is no answer
//  ! No data of the factory is kept here. The one list that stays on the phone is a driver's own deliveries, without prices
//    (app/screens/delivery-data.js).
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. PLACES
//    2. GIVING A FILE
//    3. NOTIFICATIONS
//    4. EVENTS
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. PLACES
// ──────────────────────────────────────────────────────────────────────
const LOGIN_COPY   = 'quartz-login';     // the program's own copy is made by app/data/program.js
const HOME         = self.registration.scope;
const PROGRAM      = `${HOME}program/`;
const LOOK_NOTE    = `${HOME}look`;           // which look the app has on this phone: app/data/look.js writes it
const BADGE        = `${HOME}badge-96.png`;   // the small white bell in the top bar of an Android

// ──────────────────────────────────────────────────────────────────────
//  2. GIVING A FILE
// ──────────────────────────────────────────────────────────────────────
// A file of the program. The few it does not bring (the fonts) are open, and kept with the login page.
async function programFile(request) {
  return (await caches.match(request, { ignoreSearch: true })) ?? fetch(request);
}

async function loginFile(request) {
  const copies = await caches.open(LOGIN_COPY);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await copies.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const copy = await copies.match(request.url === HOME ? `${HOME}index.html` : request, { ignoreSearch: true });
    if (copy === undefined) {
      throw error;
    }
    return copy;
  }
}

async function keepLoginPage() {
  const files = await (await fetch('files.json', { cache: 'no-store' })).json();
  const copies = await caches.open(LOGIN_COPY);
  await copies.addAll(files);
}

// ──────────────────────────────────────────────────────────────────────
//  3. NOTIFICATIONS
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
  await program.navigate(address);
}

// ──────────────────────────────────────────────────────────────────────
//  4. EVENTS
// ──────────────────────────────────────────────────────────────────────
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(keepLoginPage());
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(HOME)) {
    return;   // the database
  }
  event.respondWith(request.url.startsWith(PROGRAM) ? programFile(request) : loginFile(request));
});
self.addEventListener('push', (event) => event.waitUntil(showMessage(event.data.json())));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openProgram(event.notification.data.address));
});

// ════════════════════════════ END OF FILE ════════════════════════════
