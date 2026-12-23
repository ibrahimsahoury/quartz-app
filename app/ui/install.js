// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/install.js — putting the app on the phone with its own icon.
//  Android offers it itself and one button is enough; on iPhone he does it from the share button, so the steps are shown.
// ══════════════════════════════════════════════════════════════════════
import { explain } from './windows.js';

let androidOffer = null;   // the browser's own question, kept until he presses the button

export const isIphone = () => /iPhone|iPad/.test(navigator.userAgent);
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Open from the icon of an iPhone or an iPad: only they have this word
export const isOnAppleIcon = () => navigator.standalone === true;

// Call it once, when the app starts.
export function prepareInstalling() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    androidOffer = event;
  });
  window.addEventListener('appinstalled', () => { androidOffer = null; });
}

// True when there is something to offer: not installed yet, on a device that can.
export function canInstall() {
  return !isInstalled() && (androidOffer !== null || isIphone());
}

export async function installApp() {
  if (androidOffer !== null) {
    await androidOffer.prompt();
    androidOffer = null;   // the browser lets each offer be used once
    return;
  }
  await explain({
    title: 'تنزيل التطبيق على الآيفون',
    text: 'افتح البرنامج في متصفح Safari، واضغط زر المشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية»، ثم «إضافة».',
  });
}

// ════════════════════════════ END OF FILE ════════════════════════════
