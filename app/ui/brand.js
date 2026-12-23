// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/brand.js — the name and the picture of the app on the page: the top bar, the login card, and the lines that a phone reads when it
//  installs the app. The pages themselves carry none (shell/index.html, app/index.html), so nobody sees another name before his own.
// ══════════════════════════════════════════════════════════════════════
import { LOOK_NAMES, OWNER_LOOK } from '../data/look-names.js';
import { ICON, lookFile } from '../data/look.js';
import { html } from './html.js';
import { pictureAddress } from './parts.js';

// what a phone reads → the file of the look
const HEAD_LINES = { manifest: 'manifest.webmanifest', 'apple-touch-icon': 'apple-touch-icon.png', icon: ICON };

let shownLook = null;   // null: not known yet

// QUARTZ's own mark stands alone; an employee sees his icon
const markAddress = () => (shownLook === OWNER_LOOK ? pictureAddress('mark.png') : lookFile(shownLook, ICON));

export function showBrand(look) {
  shownLook = look;
  const name = LOOK_NAMES[look];

  // 1. The top bar
  const brand = document.querySelector('.top .brand');
  brand.setAttribute('aria-label', name);
  brand.innerHTML = html`<img class="brand-mark" src="${markAddress()}" alt="" width="34" height="34"><b class="brand-name">${name}</b>`.text;

  // 2. The browser's tab, and what a phone installs
  document.title = name;
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = name;
  for (const [kind, fileName] of Object.entries(HEAD_LINES)) {
    document.querySelector(`link[rel="${kind}"]`).href = lookFile(look, fileName);
  }
}

// The line above the login card
export const cardBrand = () => shownLook !== null
  && html`<div class="au-brand"><img class="art" src="${markAddress()}" alt="" decoding="async" draggable="false"><b>${LOOK_NAMES[shownLook]}</b></div>`;

// ════════════════════════════ END OF FILE ════════════════════════════
