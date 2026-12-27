// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/install.js — putting the app on the phone with its own icon: the button on the login page and in «الإعدادات».
//  Android offers it itself and one button is enough; on iPhone he does it from the share button, so the steps are shown.
//  ! The browser holds out its offer when it wants to, also long after the page was drawn, and each one works once. So the button comes and goes by
//    itself, and nothing else is drawn for it: what he typed on the login page stays, and what the browser filled in there.
// ══════════════════════════════════════════════════════════════════════
import { html } from './html.js';
import { explain } from './windows.js';

let androidOffer = null;    // the browser's own question, kept until he presses the button
let hasOffered   = false;   // it held one out here, and he has not said yes to any: its menu has the same way

const ON_IPHONE = {
  title: 'تنزيل التطبيق على الآيفون',
  text: 'افتح البرنامج في متصفح Safari، واضغط زر المشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية»، ثم «إضافة».',
};
const FROM_THE_MENU = {
  title: 'تنزيل التطبيق على الجهاز',
  text: 'افتح قائمة المتصفح، ثم اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
};

// An iPhone or an iPad. ! An iPad of today calls itself a Mac, and no Mac has a screen that feels his fingers.
export const isIphone = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Open from the icon of an iPhone or an iPad: only they have this word
export const isOnAppleIcon = () => navigator.standalone === true;

// True when there is something to offer: not installed yet, on a device that can.
export function canInstall() {
  return !isInstalled() && (hasOffered || isIphone());
}

// look: its classes on that page. It is there from the first drawing, hidden while there is nothing to offer.
export const installButton = (look) =>
  html`<button type="button" class="${look}" data-act="install" ${!canInstall() && 'hidden'}>تنزيل التطبيق على الجهاز</button>`;

// What the browser holds out by now: an offer, or null when the app is on the device
function noteOffer(offer) {
  androidOffer = offer;
  hasOffered = offer !== null;
  document.querySelectorAll('[data-act="install"]').forEach((button) => { button.hidden = !canInstall(); });
}

// Call it once, when the app starts.
export function prepareInstalling() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    noteOffer(event);
  });
  window.addEventListener('appinstalled', () => noteOffer(null));
}

export async function installApp() {
  if (androidOffer === null) {
    await explain(isIphone() ? ON_IPHONE : FROM_THE_MENU);
    return;
  }
  const offer = androidOffer;
  androidOffer = null;   // ! before it opens: each works once, and the browser may hold out the next one as soon as he has answered this one
  const answer = await offer.prompt();   // undefined from an older browser: there `appinstalled` tells it
  if (answer?.outcome === 'accepted') {
    noteOffer(null);
  }
}

// ════════════════════════════ END OF FILE ════════════════════════════
