// Sign-in for the legacy screens, on Lovable Cloud accounts.
// The prototype's own functions and markup stay as committed: before its scripts run, the
// browser copies it reads are written from the session; after they run, its sign-in
// functions are replaced from outside. Nothing in public/legacy is edited.
import { supabase } from "@/integrations/supabase/client";

import {
  accountMenu,
  buildState,
  isCompanyEmail,
  mergeMe,
  type HubUser,
  type SessionState,
} from "./auth-rules";
import { prepareStorage, storageIdle } from "./storage";

const AUTH_KEY = "eh-hub-session"; // the prototype's AUTH_KEY
const ME_KEY = "eh-pw-me";
const BYPASS_KEY = "eh-hub-bypass";
const VIEW_AS_KEY = "eh-hub-view-as";

const MISMATCH = "That email and password don’t match.";

interface Bridge {
  USERS: HubUser[];
  me: () => Record<string, unknown>;
}

interface LegacyWindow {
  __ehBridge?: Bridge;
  flushSave: () => void;
  authSubmit: () => void;
  authBypass: () => void;
  authForgot: () => void;
  authIn: (u: HubUser) => void;
  signOut: () => void;
  switchUser: (key: string) => void;
  userCard: () => string;
  toast: (message: string) => void;
}

let state: SessionState | null = null;
let sessionUserId: string | null = null;
let busy = false;

function store(action: () => void): void {
  try {
    action();
  } catch {
    // Storage can be blocked or full; the prototype ignores that too.
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

async function loadState(): Promise<SessionState | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  sessionUserId = userId ?? null;
  if (!userId) return null;
  const [profiles, roles] = await Promise.all([
    supabase.from("profiles").select("user_id,name,email"),
    supabase.from("user_roles").select("user_id,role"),
  ]);
  if (profiles.error) throw profiles.error;
  if (roles.error) throw roles.error;
  return buildState(userId, profiles.data, roles.data);
}

function viewedUser(current: SessionState): HubUser {
  if (current.self.role !== "Admin") return current.self;
  const key = read(VIEW_AS_KEY);
  return current.accounts.find((u) => u.key === key) ?? current.self;
}

function saveMe(user: HubUser): void {
  let saved: unknown = null;
  try {
    saved = JSON.parse(read(ME_KEY) ?? "null");
  } catch {
    saved = null;
  }
  const next = JSON.stringify(mergeMe(saved, user));
  store(() => localStorage.setItem(ME_KEY, next));
}

/** Before the legacy scripts run: make the browser copies they read match the Cloud session. */
export async function prepareSession(): Promise<void> {
  try {
    state = await loadState();
  } catch (error) {
    console.error(error);
    state = null;
  }
  if (state) {
    const self = state.self;
    store(() => {
      localStorage.setItem(AUTH_KEY, self.key);
      localStorage.removeItem(BYPASS_KEY);
    });
    saveMe(viewedUser(state));
  } else if (read(BYPASS_KEY) !== "1") {
    store(() => localStorage.removeItem(AUTH_KEY));
  }
  // The entry the prototype loads its data from: the database copy, or the browser's own.
  await prepareStorage(state, state ? sessionUserId : null);
}

// USERS and ME are top-level const/let in hub-app.js: visible to other classic scripts,
// not on window. A one-line classic script hands them over.
function bridge(): Bridge {
  const w = window as unknown as LegacyWindow;
  if (!w.__ehBridge) {
    const script = document.createElement("script");
    script.textContent = "window.__ehBridge = { USERS: USERS, me: function () { return ME; } };";
    document.head.appendChild(script);
    script.remove();
  }
  if (!w.__ehBridge) throw new Error("Legacy sign-in bridge missing");
  return w.__ehBridge;
}

function setUsers(users: HubUser[]): void {
  const list = bridge().USERS;
  list.splice(0, list.length, ...users.map((u) => ({ ...u })));
}

/** After the legacy scripts run, before their first render and sign-in check. */
export function installAuthHooks(): void {
  const w = window as unknown as LegacyWindow;
  const b = bridge();
  const prototypeUsers = b.USERS.map((u) => ({ ...u }));
  const original = {
    authBypass: w.authBypass,
    signOut: w.signOut,
    switchUser: w.switchUser,
    userCard: w.userCard,
  };
  if (state) setUsers(state.accounts);

  const leave = (): void => {
    state = null;
    store(() => {
      localStorage.removeItem(BYPASS_KEY);
      localStorage.removeItem(VIEW_AS_KEY);
    });
    setUsers(prototypeUsers);
    original.signOut();
  };

  w.authSubmit = () => {
    if (busy) return;
    const email = (document.querySelector<HTMLInputElement>("#lgEmail")?.value ?? "")
      .trim()
      .toLowerCase();
    const password = document.querySelector<HTMLInputElement>("#lgPw")?.value ?? "";
    if (!isCompanyEmail(email) || !password) {
      w.toast(MISMATCH);
      return;
    }
    busy = true;
    void (async () => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        w.toast(MISMATCH);
        return;
      }
      const next = await loadState();
      if (!next) {
        await supabase.auth.signOut();
        w.toast("This account doesn’t have access yet. Contact your administrator.");
        return;
      }
      // The person's data has to be in place before the prototype's script reads it, so the
      // page starts again signed in. Whatever was open under Bypass login is kept aside.
      w.flushSave();
      store(() => {
        localStorage.removeItem(BYPASS_KEY);
        localStorage.removeItem(VIEW_AS_KEY);
        localStorage.setItem(AUTH_KEY, next.self.key);
        localStorage.setItem("eh-hub-last-email", next.self.email);
      });
      saveMe(next.self);
      window.location.reload();
    })()
      .catch((error: unknown) => {
        console.error(error);
        w.toast("Sign in didn’t go through. Try again.");
      })
      .finally(() => {
        busy = false;
      });
  };

  w.authForgot = () => {
    const email = (document.querySelector<HTMLInputElement>("#lgEmail")?.value ?? "")
      .trim()
      .toLowerCase();
    if (!isCompanyEmail(email)) {
      w.toast("Enter your Exhibit Happy email first.");
      return;
    }
    void supabase.auth
      .resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` })
      .then(({ error }) => {
        if (error) console.error(error.message);
        // The same answer whether or not the account exists.
        w.toast("Check your email for a link to set your password.");
      });
  };

  w.authBypass = () => {
    store(() => localStorage.setItem(BYPASS_KEY, "1"));
    original.authBypass();
  };

  // After a real session the page starts again, so none of that person's data stays in memory.
  const leaveSession = (): void => {
    leave();
    void storageIdle()
      .then(() => supabase.auth.signOut({ scope: "local" }))
      .finally(() => window.location.reload());
  };

  w.signOut = () => {
    if (state) leaveSession();
    else leave();
  };

  // Admin-only "view as". It changes what the screens show, never what the database allows.
  w.switchUser = (key: string) => {
    if (!state) {
      original.switchUser(key);
      return;
    }
    if (state.self.role !== "Admin") return;
    const target = state.accounts.find((u) => u.key === key);
    if (!target) return;
    const self = state.self;
    store(() => {
      if (key === self.key) localStorage.removeItem(VIEW_AS_KEY);
      else localStorage.setItem(VIEW_AS_KEY, key);
    });
    original.switchUser(key);
    w.toast(`Viewing as ${target.name}, ${target.role}`);
  };

  w.userCard = () =>
    accountMenu(
      original.userCard(),
      state ? (state.self.role === "Admin" ? "admin" : "member") : "prototype",
    );

  // Signed out elsewhere (another tab, or the session ended): back to the sign-in screen.
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && state) leaveSession();
  });
}
