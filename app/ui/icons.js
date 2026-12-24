// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/icons.js — the line icons: the small ones of design number 8, and the ones a family can choose.
// ══════════════════════════════════════════════════════════════════════
//  CONTENTS
//    1. SMALL ICONS
//    2. FAMILY ICONS
// ══════════════════════════════════════════════════════════════════════
import { Html, html } from './html.js';

// ──────────────────────────────────────────────────────────────────────
//  1. SMALL ICONS
// ──────────────────────────────────────────────────────────────────────
const SMALL = {
  back: '<path d="M9 5l7 7-7 7"/>',
  bell: '<path d="M4 18l2-4V9a6 6 0 1 1 12 0v5l2 4ZM10 21q2 2 4 0"/>',
  calendar: '<path d="M3 5h18v16H3ZM7 3v4m10-4v4M3 10h18M8 15h2"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0"/>',
  'camera-off': '<path d="M3 3l18 18M3 7h4l2-3h6l2 3h4v13H3ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  'chevron-down': '<path d="M5 9l7 7 7-7"/>',
  close: '<path d="M5 5l14 14M5 19L19 5"/>',
  delete: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  drag: '<path d="M8 5h1m6 0h1M8 12h1m6 0h1M8 19h1m6 0h1"/>',
  edit: '<path d="M4 15L16 3q1-1 2 0l3 3q1 1 0 2L9 20l-6 1ZM14 5l5 5"/>',
  excel: '<path d="M5 2h9l5 5v15H5ZM14 2v6h5M9 11l6 7m0-7l-6 7"/>',
  'eye-off': '<path d="M3 3l18 18M9 5Q16 2 22 12l-3 4M5 8l-3 4q6 10 14 6M9 10q-1 5 5 5"/>',
  eye: '<path d="M2 12Q12-3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0"/>',
  file: '<path d="M6 2.5h8.5L19 7v14.5H6ZM14.5 2.5V7H19"/>',
  filter: '<path d="M3 4h18l-7 9v6l-4 2v-8Z"/>',
  fingerprint: '<path d="M3 10C3 0 21 0 21 11M4 17q1-1 1-4M7 20q2-4 2-9a3 3 0 0 1 6 0q0 7-2 11M12 12q0 6-2 9M17 20q2-6 1-11M7 7q4-4 9-1"/>',
  location: '<path d="M4 10a8 8 0 1 1 16 0q0 5-8 12Q4 15 4 10ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0"/>',
  lock: '<path d="M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3M12 14v3"/>',
  logout: '<path d="M11 4H4v16h7M9 12h13m-5-5 5 5-5 5"/>',
  mic: '<path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v5M9 22h6"/>',
  minus: '<path d="M5 12h14"/>',
  pdf: '<path d="M5 2h9l5 5v15H5ZM14 2v6h5M8 17q5-10 4-6t4 6Q10 14 8 17Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  print: '<path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6ZM17 11h1"/>',
  truck: '<path d="M2 6h12v11H2ZM14 10h4l4 4v3h-8ZM8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0"/>',
  person: '<path d="M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21q0-7 8-7t8 7"/>',
  undo: '<path d="M4 4v6h6M4 10a8 8 0 1 1-1 5"/>',
  search: '<path d="M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6"/>',
  sheet: '<path d="M4 3.5h16v17H4ZM4 9h16M4 14.5h16M9.5 3.5v17"/>',
  settings: '<path d="M10 3l.5-1h3L15 5l2 .8 2-.6 2 2-1 2.8 1 2 1.3.7-.6 3-2.5.5-1.2 1.6.2 2.3-2.8 1.4L13 20h-2l-2 1.5-3-1.4.1-2.4L5 16l-2.5-.4-.7-3 2.1-1.5.6-2L3 7l2-2.2 2.6.7L10 4Z M15.6 12a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0"/>'
};

export function smallIcon(name, sizePx = 20, look = '') {
  return html`<svg class="ic ${look}" width="${sizePx}" height="${sizePx}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${new Html(SMALL[name])}</svg>`;
}

// ──────────────────────────────────────────────────────────────────────
//  2. FAMILY ICONS
// ──────────────────────────────────────────────────────────────────────
// The key is what families.icon holds; the label is read out and shown as a hint.
export const FAMILY_ICONS = {
  chair: { label: 'كرسي', drawing: '<path d="M15 6h18v17H15z"/><path d="M11 23h26v5H11z"/><path d="M14 28v14M34 28v14"/>' },
  stool: { label: 'كرسي بلا ظهر', drawing: '<path d="M11 13h26v6H11z"/><path d="M15 19l-3 23M33 19l3 23M14 32h20"/>' },
  table: { label: 'طاولة', drawing: '<path d="M6 16h36v5H6z"/><path d="M10 21v20M38 21v20"/>' },
  bucket: { label: 'سطل', drawing: '<path d="M10 14h28l-3 26H13z"/><path d="M10 14c0-6 28-6 28 0"/>' },
  basket: { label: 'سلة', drawing: '<path d="M7 19h34l-4 21H11z"/><path d="M16 19l6-11M32 19l-6-11M12 27h24M13 34h22"/>' },
  crate: { label: 'صندوق', drawing: '<path d="M6 11h36v28H6z"/><path d="M18 17h12M6 24h36M15 24v15M24 24v15M33 24v15"/>' },
  cabinet: { label: 'خزانة', drawing: '<rect x="10" y="5" width="28" height="38" rx="2"/><path d="M24 5v38M20 24h1M27 24h1"/>' },
  barrel: { label: 'برميل', drawing: '<path d="M15 6h18c3.5 7 3.5 29 0 36H15c-3.5-7-3.5-29 0-36z"/><path d="M12.5 16h23M12.5 32h23"/>' },
  jerrycan: { label: 'جالون', drawing: '<path d="M12 12h18l8 8v20a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V14a2 2 0 0 1 2-2z"/><path d="M16 12V7h8v5M18 23l12 11M30 23L18 34"/>' },
  pot: { label: 'قوّارة زرع', drawing: '<path d="M8 17h32v6H8z"/><path d="M11 23l3 19h20l3-19"/><path d="M24 17c0-6 4-10 10-11M24 17c0-5-3-8-9-9"/>' },
  hanger: { label: 'علّاقة', drawing: '<path d="M20 10a4 4 0 1 1 4 4v4L41 31a2 2 0 0 1-1 3.6H8A2 2 0 0 1 7 31l17-13"/>' },
  box: { label: 'كرتونة', drawing: '<path d="M8 15l16-8 16 8v18l-16 8-16-8z"/><path d="M8 15l16 8 16-8M24 23v18"/>' },
  parts: { label: 'قطع', drawing: '<rect x="7" y="7" width="14" height="14" rx="2"/><rect x="27" y="7" width="14" height="14" rx="2"/><rect x="7" y="27" width="14" height="14" rx="2"/><rect x="27" y="27" width="14" height="14" rx="2"/>' },
  tools: { label: 'عدّة', drawing: '<path d="M30 6a8 8 0 0 0-7 11L7 33l8 8 16-16a8 8 0 0 0 11-7l-5 5-5-1-1-5z"/>' },
  layers: { label: 'طبقات', drawing: '<path d="M24 7l18 9-18 9-18-9z"/><path d="M6 24l18 9 18-9M6 32l18 9 18-9"/>' },
  tag: { label: 'تيكيت', drawing: '<path d="M6 8h16l20 20-14 14L8 22z"/><circle cx="15" cy="16" r="2.5"/>' },
};

export function familyIcon(name) {
  return html`<svg class="ic" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">${new Html(FAMILY_ICONS[name].drawing)}</svg>`;
}

// ════════════════════════════ END OF FILE ════════════════════════════
