// ══════════════════════════════════════════════════════════════════════
//  📄 app/data/session.js — the session of whoever is signed in on this phone: kept here, and renewed before its hour ends.
//
//  Why not the one inside Supabase's library: without internet it goes on trying to renew for 25 seconds, for every request again, so a
//  driver who signed in more than an hour ago waited a minute for his deliveries to open.
//
//    keep(tokens) after signing in · isKept() · accessToken(): what every request carries, or null · end(its): closes it on Supabase too
//    mark(): which session the phone keeps now · markOfHis(): the same, null when it is another employee's · keepsOther(mark): is it another one by now?
//    whose(): the employee whose window this is · isOtherIn(): does the phone keep the session of another employee by now?
//
//  ! The phone keeps one session for all its windows, and two employees may use it: one works in the browser's tab, and another one signs in
//    from the icon. So each window remembers whose it is, and what it asks never carries the token of the other one.
// ══════════════════════════════════════════════════════════════════════
import { isYoung } from './age.js';
import { otherIn } from './errors.js';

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

  // Who is signed in on this phone: the account's id inside the kept token, or null when nobody is
  function subject() {
    const kept = read();
    return kept === null ? null : claimsOf(kept.accessToken).sub;
  }

  // Whose this window is: of the one who was signed in when it was opened, then of whoever signs in here. null: nobody's, since he left here
  let his = subject();

  // ! Not when the phone keeps no session: that one is over, and he is sent out as ever.
  const isOtherIn = () => his !== null && read() !== null && subject() !== his;

  // Its life is counted on the phone's own clock from the moment it came, so a clock that is wrong changes nothing.
  function write({ access_token: accessToken, refresh_token: refreshToken }) {
    const { iat: bornAt, exp: endsAt } = claimsOf(accessToken);
    storage.setItem(SESSION_KEY, JSON.stringify({ accessToken, refreshToken, keptAt: now(), lifeMs: (endsAt - bornAt) * 1000 }));
  }

  // He signed in here.
  function keep(tokens) {
    write(tokens);
    his = subject();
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
    write(tokens);
    return tokens.access_token;
  }

  // The token that the phone keeps, or null when nobody is signed in
  async function keptToken() {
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

  // ! Never the token of another employee than the one who asked: that request fails, and nothing is sent. He may have signed in before it, or
  // while it waited for the renewal, here or in another window.
  async function accessToken() {
    const asker = his;
    if (isOtherIn()) {
      throw otherIn();
    }
    const token = await keptToken();
    const isOthers = asker !== null && token !== null && claimsOf(token).sub !== asker;
    if (isOthers) {
      throw otherIn();
    }
    return token;
  }

  // What tells one session of this phone from the next one: the number that Supabase gave it, the same after every renewal.
  // null when nobody is signed in.
  function mark() {
    const kept = read();
    return kept === null ? null : claimsOf(kept.accessToken).session_id;
  }

  // The same, for this window: null also when the phone keeps the session of another employee, which is not his to end.
  const markOfHis = () => (isOtherIn() ? null : mark());

  // Does the phone keep a session by now that is not the one with this mark? Another window of this phone signed in meanwhile.
  const keepsOther = (its) => read() !== null && mark() !== its;

  // He leaves this window: it ends the session with this mark; with no mark given, the one that the phone keeps now.
  // ! That one only: the session that another window of this phone began meanwhile stays.
  // Without internet it is still forgotten on this phone.
  async function end(its = mark()) {
    his = null;
    const kept = read();
    if (kept === null || keepsOther(its)) {
      return;
    }
    forget();
    await ask('logout?scope=local', { authorization: `Bearer ${kept.accessToken}` }, {}).catch(console.error);
  }

  return { keep, accessToken, end, mark, markOfHis, keepsOther, isKept: () => read() !== null, whose: () => his, isOtherIn };
}

// ════════════════════════════ END OF FILE ════════════════════════════
