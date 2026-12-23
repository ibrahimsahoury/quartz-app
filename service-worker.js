// ══════════════════════════════════════════════════════════════════════
//  📄 service-worker.js — gives the program its files from the phone, and opens it without internet.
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
//    3. EVENTS
// ══════════════════════════════════════════════════════════════════════

// ──────────────────────────────────────────────────────────────────────
//  1. PLACES
// ──────────────────────────────────────────────────────────────────────
const LOGIN_COPY   = 'quartz-login';     // the program's own copy is made by app/data/program.js
const HOME         = self.registration.scope;
const PROGRAM      = `${HOME}program/`;

// ──────────────────────────────────────────────────────────────────────
//  2. GIVING A FILE
// ──────────────────────────────────────────────────────────────────────
// A file of the program. The few it does not bring (the fonts, the icons) are open, and kept with the login page.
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
//  3. EVENTS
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

// ════════════════════════════ END OF FILE ════════════════════════════
