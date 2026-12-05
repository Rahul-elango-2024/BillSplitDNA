/**
 * Centralized JWT storage helper.
 *
 * Security note (MVP trade-off):
 * Storing bearer tokens in browser storage (`localStorage`) makes them accessible to
 * same-origin JavaScript if an XSS vulnerability exists. An HttpOnly, Secure cookie
 * would mitigate XSS token theft but requires CSRF protection and HTTPS in production.
 * For this local MVP, token access is isolated to this module and never logged.
 */
const TOKEN_STORAGE_KEY = "billsplitdna_access_token";

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearStoredToken() {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors cleanly
  }
}
