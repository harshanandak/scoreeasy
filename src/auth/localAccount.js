export const LAST_ACCOUNT = 'se_last_signed_in_account';

// Lightweight boolean hint that this device has signed in before. Cold `/`
// boots read it synchronously so a returning scorer sees a loading state
// instead of a logged-out marketing flash while cloud auth resolves. It is
// only a display hint: match privacy still comes from identity + ownership.
export const SIGNED_IN_HINT = 'se_signed_in_hint';

export function hasSignedInHint() {
  try {
    return globalThis.localStorage?.getItem(SIGNED_IN_HINT) === '1';
  } catch {
    return false;
  }
}

export function setSignedInHint() {
  try {
    globalThis.localStorage?.setItem(SIGNED_IN_HINT, '1');
  } catch {
    /* A hint that cannot be stored simply never shows; auth still resolves. */
  }
}

export function clearSignedInHint() {
  try {
    globalThis.localStorage?.removeItem(SIGNED_IN_HINT);
  } catch {
    /* Storage already unreadable; nothing to clear. */
  }
}

export function lastSignedInAccount() {
  try { return localStorage.getItem(LAST_ACCOUNT) || null; }
  catch { return null; }
}

export function rememberSignedInAccount(owner) {
  try {
    if (owner) localStorage.setItem(LAST_ACCOUNT, owner);
    else localStorage.removeItem(LAST_ACCOUNT);
  } catch { /* Account match writes still use their own namespace when storage is unavailable. */ }
}
