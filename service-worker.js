// ══════════════════════════════════════════════════════════════════════
//  📄 service-worker.js — gives the program its files from the phone, opens it without internet, and shows the notifications that come
//  while it is closed.
//
//  Two kinds of files under the one address:
//    program/…   downloaded after signing in by app/data/program.js, and given from the phone only. Each version stands whole in a copy of
//                its own, and a window goes on with the one that it was opened from, also when another window has brought a newer one
//    the rest    the login page: from the phone at once when it is there whole, so nobody waits for the host, or for its trouble. A new one comes
//                behind it, whole too, and shows the next time. Whatever is not on the phone comes from the internet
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
const AT_ONCE_NOTE = `${HOME}at-once`;        // there as long as this phone had room for every new login page (keepPublished)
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
// The list of this copy, address → hash, is written last: whoever opens the login page from that moment on gets the new one, all of it. The list
// names every page (…/7/ is one for each look), also those that this phone has not opened yet, and does not keep.
// ! Until 2026-12-25 they stood there without a hash, as they came: a phone from before has them so until it was online once.
const LOGIN_LOCK = 'quartz.login-page';

const underHash = (address, hash) => `${address}?${hash}`;

// e.g. …/program/app/index.html?copy=quartz-program-17… → …/program/app/index.html
const withoutQuery = (address) => address.split(/[?#]/)[0];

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

// As the phone keeps a file: without the host's word that a browser may go on with it for 10 minutes. ! The iPhone's engine takes it from its own
// memory that long, past this service worker: a new page with the code of the one before it.
const asKept = (answer) => new Response(answer.body, { headers: { 'content-type': answer.headers.get('content-type') } });

// → path → hash. ! Something else in its place is no list: an empty one would take the whole copy away.
async function publishedList() {
  const answer = await fetch(LOGIN_LIST, { cache: 'no-store' });
  const list = await answer.json();
  if (!answer.ok || typeof list['./'] !== 'string') {
    throw new Error('The list of the login page did not come');
  }
  return list;
}

// The code and the colours that a page asks for itself, and what a code file imports: found as tools/build.js finds them for the list. ! Nothing
// more, or a right list would be refused: the page of a look names its manifest and its pictures too, and no list has them.
const NAMED_IN_PAGE = /(?:href|src)="([^"#:]+\.(?:css|js))"/g;
const NAMED_IN_CODE = /^(?:import|export)\b[^;]*? from '(\.[^']+)';/gm;

const isPage = (address) => address.endsWith('/');

// → the addresses that a page or a code file names
async function namedIn(copies, address, hash) {
  const file = await copies.match(underHash(address, hash));
  const names = (await file.text()).matchAll(isPage(address) ? NAMED_IN_PAGE : NAMED_IN_CODE);
  return Array.from(names, ([, name]) => new URL(name, address).href);
}

// Does a new list name all that has to be there: the pages that open from this phone, and each file that its pages and their code ask for?
// ! One that lacks a file is good JSON too, and in the place of the list before it nothing would open any more without internet.
// files: [address, hash] of what the new list brought here. pagesHere: the addresses of the pages that open from this phone now
async function checkList(copies, files, pagesHere) {
  const inList = new Set(files.map(([address]) => address));
  const asking = files.filter(([address]) => isPage(address) || address.endsWith('.js'));
  const named = await Promise.all(asking.map(([address, hash]) => namedIn(copies, address, hash)));
  const lacking = [...pagesHere, ...named.flat()].filter((address) => !inList.has(address));
  if (lacking.length > 0) {
    throw new Error(`The list of the login page does not name ${lacking}`);
  }
}

// ! A phone that is full can't take a new login page. From then on it comes from the internet first, as long as there is no room for it: nobody
// stays with an old one. The note tells it by going away, for that needs no room.
async function write(copies, address, answer) {
  try {
    await copies.put(address, answer);
  } catch (error) {
    await copies.delete(AT_ONCE_NOTE);
    throw error;
  }
}

// The same for a list or a note, where another one stands or none. When nothing is new nothing is written, and a full phone, too, opens at once.
async function writeText(copies, address, text) {
  const there = await copies.match(address);
  if (await there?.text() !== text) {
    await write(copies, address, new Response(text));
  }
}

// page: the address that he opened, e.g. …/7/
async function keepPublished(page) {
  const published = await publishedList();
  const copies = await caches.open(LOGIN_COPY);
  const before = (await copies.keys()).map(({ url }) => url);
  const listBefore = await keptList(copies);

  // 1. Every file, and of the pages (their addresses end with /) this one and those that the phone has already
  const pages = [page, ...before].map(plainAddress);
  const all = Object.entries(published).map(([path, hash]) => [new URL(path, HOME).href, hash]);
  const wanted = all.filter(([address]) => !isPage(address) || pages.includes(address));

  // 2. What is not there yet. ! The list comes last: one file that does not come, finds no room, or is not named in a new list, and the login page
  //    before it stays
  const missing = wanted.filter(([address, hash]) => !before.includes(underHash(address, hash)));
  await Promise.all(missing.map(async ([address, hash]) =>
    write(copies, underHash(address, hash), asKept(await publishedFile(copies, address, hash)))));
  const newList = JSON.stringify(Object.fromEntries(all));
  if (newList !== JSON.stringify(listBefore)) {
    const pagesHere = Object.keys(listBefore).filter((address) => isPage(address) && before.includes(underHash(address, listBefore[address])));
    await checkList(copies, wanted, pagesHere);
  }
  await writeText(copies, LOGIN_LIST, newList);
  await writeText(copies, AT_ONCE_NOTE, '');

  // 3. The files of the ones before it go, once no open window was given its page from them. What app/data/look.js keeps here stays: it has no
  //    hash, and the list does not name it
  await forgetClosedWindows();
  const addresses = all.map(([address]) => address);
  const inUse = [...listOfWindow.values()].flatMap((list) => Object.entries(list));
  const rightOnes = [...wanted, ...inUse].map(([address, hash]) => underHash(address, hash));
  const old = before.filter((address) => !rightOnes.includes(address) && (address.includes('?') || addresses.includes(plainAddress(address))));
  await Promise.all(old.map((address) => copies.delete(address)));
}

// One opening after the other: what the first has just written looks old to one that was given an older list.
// ! A browser without locks (Safari before 15.4, Firefox before 96) does it at once.
const inTurn = (work) => (self.navigator.locks === undefined ? work() : self.navigator.locks.request(LOGIN_LOCK, work));

// The first copy, while the service worker is installed. Where a list is already, the one before it is at work on the same copy, and keeps it
// whole. ! Until 2026-12-26 a service worker left no note there.
async function keepFirst() {
  const copies = await caches.open(LOGIN_COPY);
  if (await copies.match(LOGIN_LIST) === undefined) {
    await keepPublished(HOME);
  } else {
    await writeText(copies, AT_ONCE_NOTE, '');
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

// The list of the login page that this phone has whole, address → hash. It names nothing where there is none.
async function keptList(copies) {
  const list = await copies.match(LOGIN_LIST);
  return list === undefined ? {} : list.json();
}

// → what this phone has for an address of the login page, or undefined
async function keptLoginFile(address) {
  const copies = await caches.open(LOGIN_COPY);
  const list = await keptList(copies);
  return await copies.match(underHash(address, list[address])) ?? copies.match(address);
}

// ──────────────────────────────────────────────────────────────────────
//  4. GIVING A FILE
// ──────────────────────────────────────────────────────────────────────
// A window of the login page → the list that its page was given from. ! All its files come from the same login page, also when a newer one has
// come whole meanwhile: the page of one with a file of the other may open nothing. FROM_HOST in the place of a list: its page is newer than the
// one that the phone has, so its files come from the host, and no older one instead.
// A window that is not here was opened by the service worker before this one, or on a full phone, or this one was stopped in the middle: each
// file comes from the internet first.
const listOfWindow = new Map();
const FROM_HOST = {};

// The windows of the login page that asked for no file yet. ! The browser does not name one that is still opening among the open windows
const openingWindows = new Set();

// A window that is closed holds the files of its login page no longer.
async function forgetClosedWindows() {
  const opened = [...listOfWindow.keys()].filter((id) => !openingWindows.has(id));   // ! before the browser is asked: one may open while it answers
  if (opened.length === 0) {
    return;   // e.g. while the service worker is installed: nothing that it does then may wait for windows
  }
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = windows.map(({ id }) => id);
  opened.filter((id) => !open.includes(id)).forEach((id) => listOfWindow.delete(id));
}

// An answer of the host with its body read to the end, or undefined when it brings no file: there is none (404), the host is in trouble (503), or
// the body is empty. ! It fails when the body breaks off on the way: the headers say that all is well before that is known.
async function wholeFile(answer) {
  if (!answer.ok) {
    return undefined;
  }
  const body = await answer.arrayBuffer();
  const { status, statusText, headers } = answer;
  return body.byteLength === 0 ? undefined : new Response(body, { status, statusText, headers });
}

// The file of the host. kept: what the phone has in its place, for when no answer comes, or none that brings the whole file. undefined: the phone
// has nothing, and the host's answer goes through as it is
async function fromHost(request, kept) {
  const asked = fetch(request);
  return kept === undefined ? asked : await asked.then(wholeFile).catch(() => undefined) ?? kept;
}

// A window of the login page opens: from the phone at once, when the login page is there whole.
async function loginPage(request, windowId) {
  const address = plainAddress(request.url);
  const copies = await caches.open(LOGIN_COPY);
  const list = await keptList(copies);
  const page = await copies.match(underHash(address, list[address]));
  const kept = page ?? await copies.match(address);
  if (!windowId) {   // Safari before 16 does not name it: nobody could tell which login page its files belong to
    return fromHost(request, kept);
  }
  openingWindows.add(windowId);
  const isAtOnce = await copies.match(AT_ONCE_NOTE) !== undefined;
  const opened = isAtOnce && page !== undefined ? page : await fromHost(request, kept);
  const isNewer = opened !== kept && await hashOf(opened.clone()) !== list[address];
  if (isNewer) {
    listOfWindow.set(windowId, FROM_HOST);
  } else if (opened === kept || isAtOnce) {
    listOfWindow.set(windowId, list);
  }
  return opened;
}

// What a window of the login page asks for, and the pictures of the looks for a window of the program
async function loginFile(request, windowId) {
  openingWindows.delete(windowId);
  const list = listOfWindow.get(windowId);
  if (list === FROM_HOST) {
    return fetch(request);
  }
  const address = plainAddress(request.url);
  const copies = await caches.open(LOGIN_COPY);
  return await copies.match(underHash(address, list?.[address])) ?? fromHost(request, await keptLoginFile(address));
}

// A file of the program, from one of its copies. copy: undefined on a new phone. The few that the program does not bring (the fonts) are open, and
// kept with the login page.
// ! By its whole address: with ignoreSearch Chrome looks through all the files of a copy for each one that is asked for, 0.1 seconds become 0.3.
async function fileFrom(copy, request) {
  const address = withoutQuery(request.url);
  const file = await caches.match(address, { cacheName: copy }) ?? await keptLoginFile(address);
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
// ! A new service worker gets to work once no window of the one before it is open, as browsers do by themselves. Until 2026-12-26 it took over at
// once (skipWaiting), also while the program was opening: the files on their way in that instant reached neither of the two and were asked of the
// host, which has none of the program, and an empty window stayed.
self.addEventListener('install', (event) => {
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
    event.respondWith(isProgram ? programPage(request) : loginPage(request, event.resultingClientId));
    event.waitUntil(isProgram ? removeOldCopies() : orStay(() => inTurn(() => keepPublished(request.url))));
  } else {
    event.respondWith(isProgram ? programFile(request, event.clientId) : loginFile(request, event.clientId));
  }
});
self.addEventListener('push', (event) => event.waitUntil(showMessage(event.data.json())));
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openProgram(event.notification.data.address));
});

// ════════════════════════════ END OF FILE ════════════════════════════
