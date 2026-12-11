// Which sign-in events need the app to look the person up again.
//
// supabase-js announces SIGNED_IN again every time a browser tab comes back to the front (it re-checks the saved session). That is the
// same person, so nothing has changed; treating it as a new sign-in used to blank the whole screen and reload everything on every tab switch.
export function shouldRecheckAuth(event, sessionUserId, currentUserId) {
  if (event === "SIGNED_IN") return !(sessionUserId && currentUserId && sessionUserId === currentUserId);
  return event === "SIGNED_OUT" || event === "USER_UPDATED" || event === "MFA_CHALLENGE_VERIFIED";
}

/** True when two loaded users are the same, so the screen is not redrawn for nothing. */
export function sameUser(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}
