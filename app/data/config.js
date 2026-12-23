// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/config.js — which Supabase project the app talks to.
//  Both values are public by design: they open nothing without a signed-in employee (docs/database.md).
//  ! A secret key (sb_secret_…) never goes in the app.
// ══════════════════════════════════════════════════════════════════════
export const PROJECT_URL     = 'https://yjqpojidflvzwndctlcc.supabase.co';
export const PUBLISHABLE_KEY = 'sb_publishable_rYYvmiZI4KBltodl7qfDGA_hS0P0qJ8';

// Reading photos and voice (supabase/functions/assistant). Off until the owner's key is in Supabase.
export const IS_ASSISTANT_ON = false;

// ════════════════════════════ END OF FILE ════════════════════════════
