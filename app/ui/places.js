// ══════════════════════════════════════════════════════════════════════
//  📄 app/ui/places.js — the main pages, as the path over a page writes them («العمليات ‹ تحميل بضاعة ‹ …»).
//  A page: { go (its address), title, parent }; with `act` in place of `go` it is another part of the open page, which that action opens.
// ══════════════════════════════════════════════════════════════════════
export const HOME        = { go: 'home',    title: 'الرئيسية' };
export const DEFINITIONS = { go: 'defs',    title: 'التعريفات' };
export const OPERATIONS  = { go: 'ops',     title: 'العمليات' };
export const REPORTS     = { go: 'reports', title: 'التقارير' };
export const SETTINGS    = { go: 'prefs',   title: 'الإعدادات' };

// ════════════════════════════ END OF FILE ════════════════════════════
