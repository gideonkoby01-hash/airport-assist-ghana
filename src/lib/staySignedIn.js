// "Stay signed in on this device". Ticked (the usual choice on your own phone or computer), the sign-in is kept, and the email or phone
// number is filled in next time. Unticked (a shared computer), the sign-in ends when the browser is closed. The browser keeps a sign-in
// until it is told otherwise, so "unticked" is the thing that needs remembering: a flag in the browser's long-term storage says "this sign-in
// is for one visit", and a marker in its short-term storage (gone when the browser closes) says "this visit is still going". Pure functions
// with the storages passed in; tested in staySignedIn.test.mjs.

export const VISIT_ONLY_KEY = "aag-visit-only";
export const VISIT_ALIVE_KEY = "aag-visit-alive";

/** Call after a successful sign-in. */
export function markSignIn(local, session, stay) {
  try {
    if (stay) {
      local?.removeItem(VISIT_ONLY_KEY);
      session?.removeItem(VISIT_ALIVE_KEY);
    } else {
      local?.setItem(VISIT_ONLY_KEY, "1");
      session?.setItem(VISIT_ALIVE_KEY, "1");
    }
  } catch {
    // if the browser refuses, the sign-in simply behaves as "stay signed in"
  }
}

/** True when the browser was closed since a "this visit only" sign-in, so it must end now. */
export function visitHasEnded(local, session) {
  try {
    return local?.getItem(VISIT_ONLY_KEY) === "1" && session?.getItem(VISIT_ALIVE_KEY) !== "1";
  } catch {
    return false;
  }
}

/** Forget the "this visit only" flag (after signing out, or after ending the visit). */
export function clearVisitFlags(local, session) {
  try {
    local?.removeItem(VISIT_ONLY_KEY);
    session?.removeItem(VISIT_ALIVE_KEY);
  } catch {
    // nothing to clear
  }
}

const pick = (name) => {
  try {
    return window[name];
  } catch {
    return undefined;
  }
};
export const markBrowserSignIn = (stay) => markSignIn(pick("localStorage"), pick("sessionStorage"), stay);
export const browserVisitHasEnded = () => visitHasEnded(pick("localStorage"), pick("sessionStorage"));
export const clearBrowserVisitFlags = () => clearVisitFlags(pick("localStorage"), pick("sessionStorage"));
