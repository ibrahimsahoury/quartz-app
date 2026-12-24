// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/this-phone.js — the connection of this phone to the database, the same for the login page and the program.
// ══════════════════════════════════════════════════════════════════════
import { PROJECT_URL, PUBLISHABLE_KEY } from './config.js';
import { createConnection } from './connection.js';
import { patientFetch } from './patient-fetch.js';
import { phoneMemory } from './phone-memory.js';
import { createSession } from './session.js';

// What the owner reads when he approves a new phone. e.g. 'iPhone · Safari'
function deviceLabel(userAgent) {
  const devices = ['iPhone', 'iPad', 'Android', 'Windows', 'Macintosh', 'Linux'];
  const browsers = ['Edg', 'SamsungBrowser', 'Firefox', 'Chrome', 'Safari'];   // Chrome also says Safari: the order matters
  const device = devices.find((name) => userAgent.includes(name)) ?? 'جهاز';
  const browser = browsers.find((name) => userAgent.includes(name)) ?? 'متصفح';
  return `${device} · ${browser}`;
}

export function connectThisPhone() {
  const session = createSession({
    storage: phoneMemory, authAddress: `${PROJECT_URL}/auth/v1`, publishableKey: PUBLISHABLE_KEY, fetch: patientFetch,
  });
  const supabase = window.supabase.createClient(PROJECT_URL, PUBLISHABLE_KEY, {
    accessToken: session.accessToken,
    global: { fetch: patientFetch },
    db: { retry: false },   // without internet Supabase would try again for 7 seconds before the screen could say so
  });
  return createConnection({ supabase, session, storage: phoneMemory, deviceLabel: deviceLabel(navigator.userAgent) });
}

// ════════════════════════════ END OF FILE ════════════════════════════
