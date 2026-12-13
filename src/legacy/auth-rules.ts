// Pure sign-in rules for the legacy screens: who an account is in the prototype's terms,
// and what the account menu may show. No browser or network access here, so they are tested.

export type DbRole = "admin" | "team_lead" | "estimator";
export type HubRole = "Admin" | "Team lead" | "Estimator";

/** The shape the prototype keeps in USERS and merges into ME. */
export interface HubUser {
  key: string;
  name: string;
  email: string;
  role: HubRole;
}

export interface ProfileRow {
  user_id: string;
  name: string;
  email: string;
}

export interface RoleRow {
  user_id: string;
  role: DbRole;
}

export interface SessionState {
  self: HubUser;
  /** Everyone the signed-in person may view as: all accounts for an admin, only themselves otherwise. */
  accounts: HubUser[];
}

const ROLE_LABEL: Record<DbRole, HubRole> = {
  admin: "Admin",
  team_lead: "Team lead",
  estimator: "Estimator",
};
const ROLE_ORDER: DbRole[] = ["admin", "team_lead", "estimator"];

// The prototype's own keys for its three starter users; avatars are stored under them.
const PROTOTYPE_KEYS: Record<string, string> = {
  "alexl@exhibithappy.com": "alex",
  "melissah@exhibithappy.com": "melissa",
  "elizabetht@exhibithappy.com": "liz",
};

const COMPANY_DOMAIN = "exhibithappy.com";

export function isCompanyEmail(email: string): boolean {
  const at = email.trim().toLowerCase().split("@");
  return at.length === 2 && at[0] !== "" && at[1] === COMPANY_DOMAIN;
}

/** The highest role wins; an account with no role has no access at all. */
export function topRole(roles: DbRole[]): HubRole | null {
  const top = ROLE_ORDER.find((r) => roles.includes(r));
  return top ? ROLE_LABEL[top] : null;
}

/** Keys end up inside inline onclick handlers, so only letters and digits survive. */
export function userKey(email: string): string {
  const lower = email.trim().toLowerCase();
  const known = PROTOTYPE_KEYS[lower];
  if (known) return known;
  return (lower.split("@")[0] ?? "").replace(/[^a-z0-9]/g, "") || "user";
}

export function buildState(
  userId: string,
  profiles: ProfileRow[],
  roles: RoleRow[],
): SessionState | null {
  const users = new Map<string, HubUser>();
  for (const p of profiles) {
    const role = topRole(roles.filter((r) => r.user_id === p.user_id).map((r) => r.role));
    if (!role) continue;
    users.set(p.user_id, { key: userKey(p.email), name: p.name, email: p.email, role });
  }
  const self = users.get(userId);
  if (!self) return null;
  if (self.role !== "Admin") return { self, accounts: [self] };
  const rank = (u: HubUser) => (u.role === "Admin" ? 0 : u.role === "Team lead" ? 1 : 2);
  const accounts = [...users.values()].sort(
    (a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name),
  );
  return { self, accounts };
}

type SavedMe = Record<string, unknown> & { avatars?: Record<string, unknown> };

/**
 * What the prototype's authIn() does to ME when the person changes, applied to the saved copy
 * before the script reads it: the previous person's photo is kept under their key.
 */
export function mergeMe(saved: unknown, user: HubUser): SavedMe {
  const me: SavedMe =
    saved && typeof saved === "object" && !Array.isArray(saved) ? { ...(saved as SavedMe) } : {};
  const fields = { key: user.key, name: user.name, email: user.email, role: user.role };
  if (me["key"] === user.key) return Object.assign(me, fields);
  const previous = typeof me["key"] === "string" && me["key"] ? me["key"] : "alex";
  const avatars = { ...(me.avatars ?? {}), [previous]: me["avatar"] ?? "" };
  return Object.assign(me, fields, { avatars, avatar: avatars[user.key] || "" });
}

export type MenuMode = "prototype" | "account";

const SWITCH_HEAD = '<span class="umh">Prototype: sign in as</span>';
const SWITCH_BUTTON = /<button role="menuitemradio"[^>]*class="usw[^>]*>.*?<\/button>/gs;

/**
 * The account menu the prototype draws lists every user under "Prototype: sign in as".
 * With real accounts nobody gets that list, admins included: the menu keeps the role tag,
 * Settings and Sign out. An admin's "View as" is the picker on the Dashboard.
 */
export function accountMenu(html: string, mode: MenuMode): string {
  if (mode === "prototype") return html;
  return html.replace(SWITCH_HEAD, "").replace(SWITCH_BUTTON, "");
}

export const MIN_PASSWORD = 8;

/** What is wrong with a new password as typed, in the person's words; null when it may be sent. */
export function passwordProblem(current: string, next: string, confirm: string): string | null {
  if (!current) return "Enter your current password.";
  if (next.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (next !== confirm) return "The two new passwords don’t match.";
  if (next === current) return "Choose a password different from your current one.";
  return null;
}

/** The mark on an account whose password was set for the person: true until they choose. */
export const OWN_PASSWORD_MARK = "set_own_password";

/**
 * Should "Set your own password" be shown after this sign-in? Only while the account still
 * carries the mark. It decides what is shown, never what the account may do.
 */
export function ownPasswordPending(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  return (metadata as Record<string, unknown>)[OWN_PASSWORD_MARK] === true;
}

/** What is wrong with the password typed on "Set your own password"; null when it may be sent. */
export function ownPasswordProblem(current: string, next: string): string | null {
  if (next.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (next === current) return "Choose a password different from the one you signed in with.";
  return null;
}

/** The mark on an account once "New here? Take the tour." has been shown to its person. */
export const TOUR_OFFERED_MARK = "tour_offered";

/**
 * Should the first sign-in tour card be shown? Once per person: until the account carries the
 * mark, and only after "Set your own password" has been answered.
 */
export function tourOfferDue(metadata: unknown): boolean {
  if (ownPasswordPending(metadata)) return false;
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return true;
  return (metadata as Record<string, unknown>)[TOUR_OFFERED_MARK] !== true;
}
