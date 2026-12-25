// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/session.js — the session of whoever is signed in on this phone: kept here, and renewed before its hour ends.
//
//  Why not the one inside Supabase's library: without internet it goes on trying to renew for 25 seconds, for every request again, so a
//  driver who signed in more than an hour ago waited a minute for his deliveries to open.
//
//    keep(tokens) after signing in · isKept() · accessToken(): what every request carries, or null · end(its): closes it on Supabase too
//    mark(): which session the phone keeps now · keepsOther(mark): does it keep another one by now?
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';

const SESSION_KEY     = 'quartz.session';
const RENEW_BEFORE_MS = 5 * 60 * 1000;   // so early, that no request leaves with a session that ends on its way

// Supabase answers so when a session is over: its employee was signed out, or it was renewed twice.
const OVER_STATUSES = [400, 401, 403];

// What Supabase wrote inside an access token
const claimsOf = (accessToken) => JSON.parse(atob(accessToken.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')));

// storage: phone-memory.js · authAddress: where Supabase renews and closes sessions · now: the phone's clock
export function createSession({ storage, authAddress, publishableKey, fetch, now = Date.now }) {
  let renewing = null;   // the renewal that is on its way: all requests wait for the same one

  const read = () => JSON.parse(storage.getItem(SESSION_KEY));   // null when nobody is signed in
  const forget = () => storage.removeItem(SESSION_KEY);

  // Its life is counted on the phone's own clock from the moment it came, so a clock that is wrong changes nothing.
  function keep({ access_token: accessToken, refresh_token: refreshToken }) {
    const { iat: bornAt, exp: endsAt } = claimsOf(accessToken);
    storage.setItem(SESSION_KEY, JSON.stringify({ accessToken, refreshToken, keptAt: now(), lifeMs: (endsAt - bornAt) * 1000 }));
  }

  const ask = (path, headers, body) => fetch(`${authAddress}/${path}`, {
    method: 'POST', headers: { apikey: publishableKey, 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });

  // → the new access token, or null when the session is over. Without internet it fails, and so does the request that waits for it.
  async function renew(old) {
    const answer = await ask('token?grant_type=refresh_token', {}, { refresh_token: old.refreshToken });
    const tokens = await answer.json();
    // he signed out while it was on its way, or another window renewed it
    const kept = read();
    if (kept?.refreshToken !== old.refreshToken) {
      return kept?.accessToken ?? null;
    }
    if (OVER_STATUSES.includes(answer.status)) {
      forget();
      return null;
    }
    if (!answer.ok) {
      throw new Error(`The session was not renewed: ${answer.status}`);
    }
    keep(tokens);
    return tokens.access_token;
  }

  async function accessToken() {
    const kept = read();
    if (kept === null) {
      return null;
    }
    if (isYoung(kept.keptAt, kept.lifeMs - RENEW_BEFORE_MS, now())) {
      return kept.accessToken;
    }
    renewing ??= renew(kept).finally(() => { renewing = null; });
    return renewing;
  }

  // What tells one session of this phone from the next one: the number that Supabase gave it, the same after every renewal.
  // null when nobody is signed in.
  function mark() {
    const kept = read();
    return kept === null ? null : claimsOf(kept.accessToken).session_id;
  }

  // Does the phone keep a session by now that is not the one with this mark? Another window of this phone signed in meanwhile.
  const keepsOther = (its) => read() !== null && mark() !== its;

  // Ends the session with this mark; with no mark given, the one that the phone keeps now.
  // ! That one only: the session that another window of this phone began meanwhile stays.
  // Without internet it is still forgotten on this phone.
  async function end(its = mark()) {
    const kept = read();
    if (kept === null || keepsOther(its)) {
      return;
    }
    forget();
    await ask('logout?scope=local', { authorization: `Bearer ${kept.accessToken}` }, {}).catch(console.error);
  }

  // Who is signed in on this phone: the account's id inside the kept token, or null when nobody is
  function subject() {
    const kept = read();
    return kept === null ? null : claimsOf(kept.accessToken).sub;
  }

  return { keep, accessToken, end, mark, keepsOther, isKept: () => read() !== null, subject };
}

// ════════════════════════════ END OF FILE ════════════════════════════
