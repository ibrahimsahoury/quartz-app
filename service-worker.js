// ══════════════════════════════════════════════════════════════════════
//  📄 service-worker.js — gives the program its files from the phone, opens it without internet, and shows the notifications that come
//  while it is closed.
//
//  Two kinds of files under the one address:
//    program/…   downloaded after signing in by app/data/program.js, and given from the phone only. Each version stands whole in a copy of
//                its own, and a window goes on with the one that it was opened from, also when another window has brought a newer one
//    the rest    the login page: from the phone at once when it is there whole, so nobody waits for the host, or for its trouble. A new one comes
//                behind it, whole too, and shows the next time. A phone without room for a new one asks the host first, and holds it in the memory:
//                it opens there when all of it has come, else the one of the phone. Whatever is not on the phone comes from the internet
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

// How long a window waits for a new login page where the host is asked first: as long as app/entry.js waits for a new version of the program
const LONGEST_WAIT_MS = 6000;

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

// The windows of the program that asked for no file yet → their copy. ! The browser does not name one that is still opening among the open windows
const openingPrograms = new Map();

// After an update: the versions before it, once no open window works with them.
async function removeOldCopies() {
  const names = await programCopies();
  const newest = await newestCopy();
  const opening = [...openingPrograms.values()];   // ! before the browser is asked: one may open while it answers
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const inUse = [...opening, ...windows.map(({ url }) => copyInAddress(url))];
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
//
// Where a function takes a login page it is { list, held }:
//   list   address → hash, for all its files
//   held   address?hash → file, for those that this phone had no room for: they stay in the memory, for the window that was given this login page
const LOGIN_LOCK = 'quartz.login-page';
const NOTHING = new Map();   // held of a login page that stands on the phone whole

const underHash = (address, hash) => `${address}?${hash}`;
const isPage = (address) => address.endsWith('/');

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

// As the host names the types of our files. ! Its answer is asked only for a kind that is new here: right bytes that came as text never ran again.
const TYPES = { html: 'text/html; charset=utf-8', js: 'application/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2' };
const typeOf = (address, file) => TYPES[isPage(address) ? 'html' : address.split('.').at(-1)] ?? file.headers.get('content-type');

// As the phone keeps a file: with the type of its name, and without the host's word that a browser may go on with it for 10 minutes. ! The iPhone's
// engine takes it from its own memory that long, past this service worker: a new page with the code of the one before it.
const asKept = (address, file) => new Response(file.body, { headers: { 'content-type': typeOf(address, file) } });

// → path → hash. ! Something else in its place is no list: an empty one would take the whole copy away.
async function publishedList() {
  const answer = await fetch(LOGIN_LIST, { cache: 'no-store' });
  const list = await answer.json();
  if (!answer.ok || typeof list['./'] !== 'string') {
    throw new Error('The list of the login page did not come');
  }
  return list;
}

// → a file of this login page, or undefined where it is not here. ! A phone from before has no list, and its files stand there without a hash.
// Whatever an older service worker, or app/data/look.js, wrote there as it came is given as it would be kept today.
async function fileIn(copies, { list, held }, address) {
  const place = underHash(address, list[address]);
  const file = held.get(place)?.clone() ?? await copies.match(place) ?? await copies.match(address);
  const isAsItCame = file !== undefined && (file.headers.get('content-type') !== typeOf(address, file) || file.headers.has('cache-control'));
  return isAsItCame ? asKept(address, file) : file;
}

// The code and the colours that a page asks for itself, and what a code file imports: found as tools/build.js finds them for the list. ! Nothing
// more, or a right list would be refused: the page of a look names its manifest and its pictures too, and no list has them.
const NAMED_IN_PAGE = /(?:href|src)="([^"#:]+\.(?:css|js))"/g;
const NAMED_IN_CODE = /^(?:import|export)\b[^;]*? from '(\.[^']+)';/gm;

// → the addresses that a page or a code file of a login page names
async function namedIn(copies, login, address) {
  const file = await fileIn(copies, login, address);
  const names = (await file.text()).matchAll(isPage(address) ? NAMED_IN_PAGE : NAMED_IN_CODE);
  return Array.from(names, ([, name]) => new URL(name, address).href);
}

// Does a new list name all that has to be there: the pages that open from this phone, and each file that its pages and their code ask for?
// ! One that lacks a file is good JSON too, and in the place of the list before it nothing would open any more without internet.
// login: the new one. brought: the addresses of its files that are here now. pagesHere: those of the pages that open from this phone now
async function checkList(copies, login, brought, pagesHere) {
  const asking = brought.filter((address) => isPage(address) || address.endsWith('.js'));
  const named = await Promise.all(asking.map((address) => namedIn(copies, login, address)));
  const lacking = [...pagesHere, ...named.flat()].filter((address) => !brought.includes(address));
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

// A file of a new login page that finds no room on the phone is held.
async function keepOrHold(copies, held, place, file) {
  try {
    await write(copies, place, file.clone());
  } catch (error) {
    console.error(error);
    held.set(place, file);
  }
}

// A new login page that stands on the phone whole takes the place of the ones before it. files: [address, hash] of those that it has there.
// before: the addresses that the phone had
async function putInPlace(copies, { list }, files, before) {
  await writeText(copies, LOGIN_LIST, JSON.stringify(list));
  await writeText(copies, AT_ONCE_NOTE, '');

  // The files of the ones before it go, once no open window was given its page from them. What app/data/look.js keeps here stays: it has no
  // hash, and the list does not name it
  const isOneUnknown = await forgetClosedWindows();
  if (isOneUnknown) {
    return;   // its page may be of any of them
  }
  const inUse = [...loginOfWindow.values()].flatMap((login) => Object.entries(login.list));
  const rightOnes = [...files, ...inUse].map(([address, hash]) => underHash(address, hash));
  const old = before.filter((address) => !rightOnes.includes(address) && (address.includes('?') || plainAddress(address) in list));
  await Promise.all(old.map((address) => copies.delete(address)));
}

// page: the address that he opened, e.g. …/7/. → the newest login page, once all of it is here: on the phone, or held where there is no room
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
  const newest = { list: Object.fromEntries(all), held: new Map() };
  await Promise.all(missing.map(async ([address, hash]) =>
    keepOrHold(copies, newest.held, underHash(address, hash), asKept(address, await publishedFile(copies, address, hash)))));
  if (JSON.stringify(newest.list) !== JSON.stringify(listBefore)) {
    const pagesHere = Object.keys(listBefore).filter((address) => isPage(address) && before.includes(underHash(address, listBefore[address])));
    const pagesOfBefore = before.filter(isPage);   // without a hash
    await checkList(copies, newest, wanted.map(([address]) => address), [...pagesHere, ...pagesOfBefore]);
  }
  if (newest.held.size === 0) {
    await orStay(() => putInPlace(copies, newest, wanted, before));   // ! the list alone may find no room, too
  } else {
    await forgetClosedWindows();   // and what was held for them
  }
  return newest;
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
  return fileIn(copies, { list: await keptList(copies), held: NOTHING }, address);
}

// ──────────────────────────────────────────────────────────────────────
//  4. GIVING A FILE
// ──────────────────────────────────────────────────────────────────────
// A window of the login page → the login page that its page was given from. ! All its files come from the same one, also when a newer one has come
// whole meanwhile: the page of one with a file of the other may open nothing. FROM_HOST in its place: the page is newer than the login page that the
// phone has, so its files come from the host, and no older one instead.
const loginOfWindow = new Map();
const FROM_HOST = { list: {}, held: NOTHING };
const NAMELESS = 'no name';   // Safari before 16 does not name a window that opens: there the one that opened last stands for all
const loginOf = (id) => loginOfWindow.get(id) ?? loginOfWindow.get(NAMELESS);

// The windows of the login page that asked for no file yet. ! The browser does not name one that is still opening among the open windows
const openingWindows = new Set();

// A window that is closed holds the files of its login page no longer. → is one open that this service worker does not know? (fileOfUnknown)
async function forgetClosedWindows() {
  if (loginOfWindow.size === 0) {
    return false;   // while the service worker is installed: nothing that it does then may wait for windows
  }
  const opened = [...loginOfWindow.keys()].filter((id) => !openingWindows.has(id));   // ! before the browser is asked: one may open while it answers
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const open = windows.map(({ id }) => id);
  opened.filter((id) => !open.includes(id)).forEach((id) => loginOfWindow.delete(id));
  return windows.some(({ id, url }) => url.startsWith(HOME) && !url.startsWith(PROGRAM) && loginOf(id) === undefined);
}

// Where the host is asked first: the newest login page, once all of it is here, else the one that the phone keeps.
// ! Until 2026-12-27 a new page was given as soon as it came, and whatever was not empty stood for it: a part of the page, or the new page whose code
// did not come. A white window opened, though the phone had a login page that works.
// bringing: keepPublished() at work for this opening. Why it failed is told where it was started
async function newestInTime(bringing, kept) {
  let timer;
  const isLate = new Promise((resolve) => { timer = setTimeout(resolve, LONGEST_WAIT_MS); });
  const newest = await Promise.race([bringing.catch(() => undefined), isLate]);
  clearTimeout(timer);
  return newest ?? kept;
}

// A page that this phone does not have: the host's answer goes through as it is. When it is the page of the login page that the phone has, it is
// given as the phone would keep it, and its files come from there.
async function pageOfHost(request, id, kept) {
  const page = await fetch(request);
  const isOfPhone = await hashOf(page.clone()) === kept.list[plainAddress(request.url)];
  loginOfWindow.set(id, isOfPhone ? kept : FROM_HOST);
  return isOfPhone ? asKept(plainAddress(request.url), page) : page;
}

// A window of the login page opens: from the phone at once, when the login page is there whole and there was room for every new one.
async function loginPage(request, windowId, bringing) {
  const address = plainAddress(request.url);
  const copies = await caches.open(LOGIN_COPY);
  const kept = { list: await keptList(copies), held: NOTHING };
  const id = windowId || NAMELESS;
  openingWindows.add(id);
  loginOfWindow.set(id, kept);   // ! before it waits: its files stay as long
  const isAtOnce = windowId && await copies.match(AT_ONCE_NOTE) !== undefined;
  const hasNothing = kept.list[HOME] === undefined && await copies.match(address) === undefined;
  const login = isAtOnce || hasNothing ? kept : await newestInTime(bringing, kept);
  const opened = await fileIn(copies, login, address);
  if (opened === undefined) {
    return pageOfHost(request, id, kept);
  }
  loginOfWindow.set(id, login);
  return opened;
}

// Opens a window anew at its own address, once. → whether it does
// ! With a word before the #, or the browser would only move inside the page. The word tells, too, that it was done: in a browser that names a window
// otherwise when it asks than when it opens it would go round for ever.
async function openAnew(window) {
  const address = new URL(window.url);
  if (address.search !== '') {
    return false;
  }
  address.search = 'again';
  try {
    await window.navigate(address.href);
    return true;
  } catch (error) {
    console.error(error);   // e.g. an older Safari
    return false;
  }
}

// The windows that open anew → the promise whether they do: each asks for many files at once
const openedAnew = new Map();

// Is this file the same in every login page that this window may have been given? Its page came from the phone, where that opens its own at once and
// has the page. ! When a new login page has come the one before it stands there too, until its windows are closed.
async function isSameInAll(copies, window, address) {
  const kept = (await copies.keys()).map(({ url }) => withoutQuery(url));
  const isAtOnce = kept.includes(AT_ONCE_NOTE);
  return isAtOnce && kept.includes(plainAddress(window.url)) && kept.filter((one) => one === address).length === 1;
}

// What a window asks for that this service worker does not know: a browser stops it when it likes, and which page it gave to which window is
// forgotten. The file is the one of the phone. ! Code or colours of one login page with the page of another may open nothing, so where that could be
// the window opens anew. It is still opening then, and nothing is typed there. A picture or a font does no harm.
async function fileOfUnknown(copies, windowId, address) {
  const file = await keptLoginFile(address);
  const isHarmless = file === undefined || !/\.(?:css|js)$/.test(address);
  const window = isHarmless ? undefined : await self.clients.get(windowId);
  if (window === undefined || await isSameInAll(copies, window, address)) {
    return file;
  }
  if (!openedAnew.has(windowId)) {
    openedAnew.set(windowId, openAnew(window));
  }
  return await openedAnew.get(windowId) ? Response.error() : file;
}

// What a window of the login page asks for, and the pictures of the looks for a window of the program
async function loginFile(request, windowId) {
  openingWindows.delete(windowId);
  const login = loginOf(windowId);
  if (login === FROM_HOST) {
    return fetch(request);
  }
  const address = plainAddress(request.url);
  const copies = await caches.open(LOGIN_COPY);
  const file = login === undefined ? await fileOfUnknown(copies, windowId, address) : await fileIn(copies, login, address);
  return file ?? fetch(request);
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
async function programPage(request, windowId) {
  const address = new URL(request.url);
  const newest = await newestCopy();
  if (newest !== undefined && copyInAddress(address) !== newest) {
    address.searchParams.set('copy', newest);
    return Response.redirect(address);
  }
  openingPrograms.set(windowId, newest);
  return fileFrom(newest, request);
}

// Anything that an open window asks for, later too: e.g. the library that makes a PDF
async function programFile(request, clientId) {
  const window = await self.clients.get(clientId);
  openingPrograms.delete(clientId);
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
  if (request.mode === 'navigate' && isProgram) {
    event.respondWith(programPage(request, event.resultingClientId));
    event.waitUntil(removeOldCopies());
  } else if (request.mode === 'navigate') {
    const bringing = inTurn(() => keepPublished(request.url));
    event.respondWith(loginPage(request, event.resultingClientId, bringing));
    event.waitUntil(orStay(() => bringing));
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
