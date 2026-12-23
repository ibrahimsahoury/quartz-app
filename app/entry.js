// ══════════════════════════════════════════════════════════════════════
//  📄 app/entry.js — the open login page (shell/index.html): signing in, then downloading the program and opening it.
//  Whoever is signed in already passes through it to the program, with the newest version when there is internet.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. OPENING THE PROGRAM
//    2. START
// ══════════════════════════════════════════════════════════════════════
import { ActionError } from './data/connection.js';
import { keepVersion, keptVersion, newestVersion, PROGRAM_PAGE } from './data/program.js';
import { connectThisPhone } from './data/this-phone.js';
import { loginPage, setupPage } from './screens/login.js';
import { prepareInstalling } from './ui/install.js';
import { createPages } from './ui/pages.js';

// ──────────────────────────────────────────────────────────────────────
//  1. OPENING THE PROGRAM
// ──────────────────────────────────────────────────────────────────────
// Where the internet is weak, the version on the phone opens after this time.
const LONGEST_WAIT_MS = 6000;

let isSignedIn = false;
const view = document.getElementById('view');

const app = {
  connection: connectThisPhone(),
  pages: null,
  // after signing in
  open: async () => {
    isSignedIn = true;
    app.pages.refresh();
  },
};

// part: how much is done, from 0 to 1, or null when it is not known
function showProgress(part) {
  const percent = part === null ? '' : ` ${Math.round(part * 100)}%`;
  view.querySelector('[role="status"] p').textContent = `جارٍ تنزيل البرنامج…${percent}`;
}

// → the newest version, or null when his session is over or the owner stopped him
async function askForVersion() {
  const account = await app.connection.readAccount();
  return account === null ? null : newestVersion(app.connection);
}

const waitedLongEnough = () => new Promise((_resolve, reject) => {
  setTimeout(() => reject(new ActionError('الإنترنت ضعيف. حاول مرة أخرى.', true)), LONGEST_WAIT_MS);
});

// A page that is only «جارٍ التحميل…»: when its work ends, the program opens in its place.
const openingPage = {
  load: async () => {
    const kept = await keptVersion();
    try {
      const version = await (kept === null ? askForVersion() : Promise.race([askForVersion(), waitedLongEnough()]));
      if (version === null) {
        await app.connection.logOut();
        isSignedIn = false;
        app.pages.refresh();
        return;
      }
      await keepVersion(app.connection, version, showProgress);
    } catch (error) {
      // no internet, or trouble in the store: the version on the phone is whole and opens
      const canOpenWithout = kept !== null && error instanceof ActionError;
      if (!canOpenWithout) {
        throw error;
      }
    }
    await navigator.serviceWorker.ready;   // it gives the program its files
    location.replace(PROGRAM_PAGE);
    await new Promise(() => {});   // nothing more to draw here
  },
  render: () => '',
  actions: {},
};

// ──────────────────────────────────────────────────────────────────────
//  2. START
// ──────────────────────────────────────────────────────────────────────
const signedOutPages = { login: loginPage(app), setup: setupPage(app) };

function findPage(address) {
  if (isSignedIn) {
    return { name: 'opening', page: openingPage };
  }
  const name = address.startsWith('setup') ? 'setup' : 'login';
  return { name, page: signedOutPages[name] };
}

async function start() {
  prepareInstalling();
  navigator.serviceWorker.register('service-worker.js');
  app.pages = createPages({ view, findPage, beforeShowing: async () => {}, onShown: () => {} });
  isSignedIn = app.connection.isSignedIn();
  await app.pages.refresh();
}

start();

// ════════════════════════════ END OF FILE ════════════════════════════
