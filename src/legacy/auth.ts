// Sign-in for the legacy screens, on Lovable Cloud accounts.
// The prototype's own functions and markup stay as committed: before its scripts run, the
// browser copies it reads are written from the session; after they run, its sign-in
// functions are replaced from outside. Nothing in public/legacy is edited.
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { installChip } from "./chip";

import {
  accountMenu,
  buildState,
  bypassAllowed,
  isCompanyEmail,
  mergeMe,
  ownPasswordPending,
  userKey,
  type HubUser,
  type SessionState,
} from "./auth-rules";
import { askOwnPassword } from "./first-password";
import { openChangePassword } from "./password";
import { MODE_KEY, prepareStorage, storageIdle } from "./storage";
import { ESTIMATING_HOST } from "./storage-rules";

const AUTH_KEY = "eh-hub-session"; // the prototype's AUTH_KEY
const ME_KEY = "eh-pw-me";
const BYPASS_KEY = "eh-hub-bypass";
const VIEW_AS_KEY = "eh-hub-view-as";

const PHOTOS = "avatars";
const PHOTO_SYNC_KEY = "eh-hub-photo-synced";
const PHOTO_FAILED = "Your photo could not be saved. It stays in this browser only.";

const MISMATCH = "That email and password don’t match.";
// Emailed links always open on the Hub's own domain, wherever the request was made.
const RESET_URL = `https://${ESTIMATING_HOST}/reset-password`;
const NOT_SIGNED_IN = "Not signed in. Nothing you change here saves.";
const BANNER_ID = "ehbypass";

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
  renderAuth: () => void;
  EH_changePassword?: () => void;
  signOut: () => void;
  setMe: (key: string, value: unknown) => void;
  saveMe: () => void;
  switchUser: (key: string) => void;
  userCard: () => string;
  toast: (message: string) => void;
}

let state: SessionState | null = null;
let sessionUserId: string | null = null;
let busy = false;
// Saved photos by the prototype's user key: this person's, and for an admin everyone's.
let photos = new Map<string, string>();
// Everyone's saved photo by name, for every face the screens draw (team lists, the queue,
// the job team). Any signed-in person may see them.
let photosByName = new Map<string, string>();
// A photo this browser holds for the signed-in person that is not saved yet.
let unsavedPhoto = "";

// The generated client is typed per table; the photo calls are few and simple.
const cloud = supabase as unknown as SupabaseClient;
const photoPath = (userId: string): string => `${userId}/avatar.jpg`;

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Photo could not be read"));
    reader.readAsDataURL(blob);
  });
}

/** Every saved photo, by the person's email. */
async function loadPhotos(
  rows: { email: string; avatar_path: string | null }[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  await Promise.all(
    rows.map(async (row) => {
      if (!row.avatar_path) return;
      const file = await cloud.storage.from(PHOTOS).download(row.avatar_path);
      if (file.error) return;
      found.set(row.email, await asDataUrl(file.data));
    }),
  );
  return found;
}

/** The signed-in person's own photo: saved, replaced, or removed when blank. */
async function savePhoto(userId: string, dataUrl: string): Promise<void> {
  const path = photoPath(userId);
  if (dataUrl) {
    const blob = await (await fetch(dataUrl)).blob();
    const up = await cloud.storage
      .from(PHOTOS)
      .upload(path, blob, { upsert: true, cacheControl: "0", contentType: "image/jpeg" });
    if (up.error) throw up.error;
  } else {
    const gone = await cloud.storage.from(PHOTOS).remove([path]);
    if (gone.error) throw gone.error;
  }
  const set = await cloud.rpc("set_my_avatar_path", { _path: dataUrl ? path : null });
  if (set.error) throw set.error;
}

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

// The signed-in person's saved choices from Settings > Notifications (the prototype's ME.np).
let myNotify: Record<string, unknown> = {};

async function loadState(): Promise<SessionState | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  sessionUserId = userId ?? null;
  if (!userId) return null;
  const [profiles, roles] = await Promise.all([
    supabase.from("profiles").select("user_id,name,email,avatar_path,notify"),
    supabase.from("user_roles").select("user_id,role"),
  ]);
  if (profiles.error) throw profiles.error;
  if (roles.error) throw roles.error;
  const next = buildState(userId, profiles.data, roles.data);
  const mine = profiles.data.find((p) => p.user_id === userId)?.notify;
  myNotify = mine && typeof mine === "object" && !Array.isArray(mine) ? mine : {};
  if (next) {
    const keys = new Set(next.accounts.map((u) => u.key));
    const byEmail = await loadPhotos(profiles.data);
    photos = new Map();
    photosByName = new Map();
    for (const p of profiles.data) {
      const photo = byEmail.get(p.email);
      if (!photo) continue;
      photosByName.set(p.name, photo);
      if (keys.has(userKey(p.email))) photos.set(userKey(p.email), photo);
    }
  }
  return next;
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
  const me = mergeMe(saved, user);
  // Saved notification choices win over what this browser held.
  if (state && user.key === state.self.key) {
    const local = me["np"];
    me["np"] = { ...(local && typeof local === "object" ? local : {}), ...myNotify };
  }
  if (state) {
    // Saved photos win over whatever this browser held.
    const self = state.self.key;
    const local = typeof me["avatar"] === "string" ? me["avatar"] : "";
    const mine = user.key === self ? local : String(me.avatars?.[self] ?? "");
    // Once, a photo this browser held from before photos were saved is sent up. After that
    // no saved photo means there is none, here as everywhere else.
    const first = read(PHOTO_SYNC_KEY) !== sessionUserId;
    unsavedPhoto = !photos.has(self) && first ? mine : "";
    me.avatars = { ...(me.avatars ?? {}), ...Object.fromEntries(photos) };
    if (!photos.has(self) && !first) {
      me.avatars[self] = "";
      if (user.key === self) me["avatar"] = "";
    }
    const photo = photos.get(user.key);
    if (photo) me["avatar"] = photo;
    const owner = sessionUserId ?? "";
    store(() => localStorage.setItem(PHOTO_SYNC_KEY, owner));
  }
  const next = JSON.stringify(me);
  store(() => localStorage.setItem(ME_KEY, next));
}

/** Bypass login exists on preview addresses only; anywhere else it is as if it was never used. */
function bypassOn(): boolean {
  return bypassAllowed(window.location.hostname) && read(BYPASS_KEY) === "1";
}

/** Is someone signed in, with a real account or (on a preview) through Bypass login? */
export function hasSession(): boolean {
  return state !== null || bypassOn();
}

// While Bypass login is open, a bar along the bottom says nothing saves. It follows the
// prototype's own tour bar: the page and the sidebar make room, nothing is covered.
const BANNER_CSS = `
#${BANNER_ID}{position:fixed;left:0;right:0;bottom:0;z-index:60;height:36px;display:flex;align-items:center;justify-content:center;gap:8px;padding:0 16px;background:var(--eh-warn-surface,#fff4d6);color:var(--eh-warn-ink,#6b4a00);border-top:1px solid var(--eh-warn-border,#e6c15c);font:600 13px/1 var(--body);text-align:center}
html.ehbypass body{padding-bottom:36px}
html.ehbypass .side{max-height:calc(100dvh - 24px - 36px)}
html.ehbypass .toast{bottom:max(56px,calc(env(safe-area-inset-bottom,0px) + 36px))}
html.ehbypass.authon #${BANNER_ID}{display:none}
`;

function showBypassBanner(on: boolean): void {
  document.documentElement.classList.toggle("ehbypass", on);
  const shown = document.getElementById(BANNER_ID);
  if (!on) {
    shown?.remove();
    return;
  }
  if (shown) return;
  if (!document.getElementById(`${BANNER_ID}-css`)) {
    const style = document.createElement("style");
    style.id = `${BANNER_ID}-css`;
    style.textContent = BANNER_CSS;
    document.head.appendChild(style);
  }
  const bar = document.createElement("div");
  bar.id = BANNER_ID;
  bar.setAttribute("role", "status");
  bar.textContent = NOT_SIGNED_IN;
  document.body.appendChild(bar);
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
  } else if (!bypassOn()) {
    // No account and no Bypass (or Bypass left over on an address that no longer has it).
    store(() => {
      localStorage.removeItem(AUTH_KEY);
      localStorage.removeItem(BYPASS_KEY);
    });
  }
  // The entry the prototype loads its data from: the database copy, or the browser's own.
  await prepareStorage(state, state ? sessionUserId : null, state ? photosByName : new Map());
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
    renderAuth: w.renderAuth,
    signOut: w.signOut,
    setMe: w.setMe,
    switchUser: w.switchUser,
    userCard: w.userCard,
  };
  if (state) setUsers(state.accounts);

  // A photo set on the Settings screen is saved to the person's account. While an admin is
  // viewing as someone else, that person's photo is not theirs to change.
  const keepPhoto = (dataUrl: string): void => {
    if (!state || !sessionUserId) return;
    savePhoto(sessionUserId, dataUrl).catch((error: unknown) => {
      console.error(error);
      w.toast(PHOTO_FAILED);
    });
  };
  w.setMe = (key, value) => {
    original.setMe(key, value);
    const me = b.me();
    if (key === "avatar" && state && me["key"] === state.self.key)
      keepPhoto(typeof me["avatar"] === "string" ? me["avatar"] : "");
  };
  // Choices in Settings > Notifications are saved to the person's account, so the emails
  // respect them wherever they sign in. Not while an admin is viewing as someone else.
  const saveMeHere = w.saveMe;
  w.saveMe = () => {
    saveMeHere();
    const me = b.me();
    const np = me["np"];
    if (!state || me["key"] !== state.self.key || !np || typeof np !== "object") return;
    const choices = JSON.parse(JSON.stringify(np)) as Json;
    void supabase.rpc("set_my_notify", { _notify: choices }).then(({ error }) => {
      if (!error) return;
      console.error(error);
      w.toast("That choice was not saved. Try again.");
    });
  };
  // A photo this browser already held, from before photos were saved.
  if (unsavedPhoto) keepPhoto(unsavedPhoto);

  const leave = (): void => {
    state = null;
    showBypassBanner(false);
    store(() => {
      localStorage.removeItem(BYPASS_KEY);
      localStorage.removeItem(VIEW_AS_KEY);
      localStorage.removeItem(MODE_KEY);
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
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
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
      // First sign-in with a password that was set for them: offered once, before the app opens.
      if (ownPasswordPending(data.user.user_metadata)) await askOwnPassword(password);
      // The person's data has to be in place before the prototype's script reads it, so the
      // page starts again signed in. Whatever was open under Bypass login is kept aside.
      w.flushSave();
      store(() => {
        localStorage.removeItem(BYPASS_KEY);
        localStorage.removeItem(VIEW_AS_KEY);
        // A fresh sign-in always opens on live data.
        localStorage.removeItem(MODE_KEY);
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
    void supabase.auth.resetPasswordForEmail(email, { redirectTo: RESET_URL }).then(({ error }) => {
      if (error) console.error(error.message);
      // The same answer whether or not the account exists.
      w.toast("Check your email for a link to set your password.");
    });
  };

  const mayBypass = bypassAllowed(window.location.hostname);

  w.authBypass = () => {
    if (!mayBypass) return;
    store(() => localStorage.setItem(BYPASS_KEY, "1"));
    original.authBypass();
    showBypassBanner(true);
  };

  // The prototype's sign-in screen, drawn by its own code. Off the preview addresses its
  // Bypass login button, the "OR" above it and the note below it are taken out.
  w.renderAuth = () => {
    original.renderAuth();
    const gate = document.getElementById("authgate");
    if (!gate) return;
    const button = gate.querySelector('button[onclick="authBypass()"]');
    const note = gate.querySelector<HTMLElement>(".bynote");
    if (mayBypass) {
      if (note) note.textContent = `${note.textContent ?? ""} ${NOT_SIGNED_IN}`;
      return;
    }
    gate.querySelector(".or")?.remove();
    button?.remove();
    note?.remove();
  };

  // Chip AI and the meeting summaries, for signed-in accounts.
  installChip(() => state !== null);

  // Settings > Sign-in > Change password.
  w.EH_changePassword = () => {
    if (!state) {
      w.toast("Password changes work once you sign in with your own account.");
      return;
    }
    openChangePassword(state.self.email, w.toast);
  };

  if (!state && bypassOn()) showBypassBanner(true);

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

  w.userCard = () => accountMenu(original.userCard(), state ? "account" : "prototype");

  // Signed out elsewhere (another tab, or the session ended): back to the sign-in screen.
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT" && state) leaveSession();
  });
}
