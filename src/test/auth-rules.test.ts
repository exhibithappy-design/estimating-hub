import { describe, expect, it } from "vitest";

import {
  accountMenu,
  buildState,
  bypassAllowed,
  isCompanyEmail,
  mergeMe,
  passwordProblem,
  topRole,
} from "@/legacy/auth-rules";

const profiles = [
  { user_id: "u-alex", name: "Alex Lancuba", email: "alexl@exhibithappy.com" },
  { user_id: "u-mel", name: "Melissa Hengst", email: "melissah@exhibithappy.com" },
  { user_id: "u-liz", name: "Liz Tran", email: "elizabetht@exhibithappy.com" },
  { user_id: "u-naomi", name: "Naomi Maggio", email: "naomim@exhibithappy.com" },
  { user_id: "u-none", name: "No Role", email: "norole@exhibithappy.com" },
];
const roles = [
  { user_id: "u-alex", role: "admin" as const },
  { user_id: "u-mel", role: "admin" as const },
  { user_id: "u-liz", role: "estimator" as const },
  { user_id: "u-naomi", role: "estimator" as const },
];

const menu =
  '<div class="umenu" role="menu"><span class="tag pk">Admin</span><span class="umh">Prototype: sign in as</span>' +
  '<button role="menuitemradio" aria-checked="true" class="usw on" onclick="switchUser(\'alex\')"><span>Alex Lancuba</span><small>Admin</small></button>' +
  '<button role="menuitemradio" aria-checked="false" class="usw " onclick="switchUser(\'liz\')"><span>Liz Tran</span><small>Estimator</small></button>' +
  '<span class="usep"></span><button role="menuitem" class="signout" onclick="signOut()"><span>Sign out</span></button></div>';

describe("sign-in rules", () => {
  it("accepts company email only", () => {
    expect(isCompanyEmail("naomim@exhibithappy.com")).toBe(true);
    expect(isCompanyEmail(" AlexL@ExhibitHappy.com ")).toBe(true);
    expect(isCompanyEmail("alex@gmail.com")).toBe(false);
    expect(isCompanyEmail("alex@exhibithappy.com.evil.com")).toBe(false);
    expect(isCompanyEmail("@exhibithappy.com")).toBe(false);
  });

  it("gives an account without a role no access", () => {
    expect(topRole([])).toBeNull();
    expect(buildState("u-none", profiles, roles)).toBeNull();
    expect(buildState("u-unknown", profiles, roles)).toBeNull();
  });

  it("makes Alex and Melissa admins and the estimators estimators", () => {
    expect(buildState("u-alex", profiles, roles)?.self).toEqual({
      key: "alex",
      name: "Alex Lancuba",
      email: "alexl@exhibithappy.com",
      role: "Admin",
    });
    expect(buildState("u-mel", profiles, roles)?.self.role).toBe("Admin");
    expect(buildState("u-liz", profiles, roles)?.self.role).toBe("Estimator");
    expect(buildState("u-naomi", profiles, roles)?.self).toMatchObject({
      key: "naomim",
      role: "Estimator",
    });
  });

  it("lets only admins view as someone else", () => {
    const admin = buildState("u-alex", profiles, roles);
    expect(admin?.accounts.map((u) => u.name)).toEqual([
      "Alex Lancuba",
      "Melissa Hengst",
      "Liz Tran",
      "Naomi Maggio",
    ]);
    expect(buildState("u-liz", profiles, roles)?.accounts.map((u) => u.name)).toEqual(["Liz Tran"]);

    expect(accountMenu(menu, "prototype")).toBe(menu);
    const adminMenu = accountMenu(menu, "admin");
    expect(adminMenu).toContain('<span class="umh">View as</span>');
    expect(adminMenu).toContain("switchUser('liz')");
    const memberMenu = accountMenu(menu, "member");
    expect(memberMenu).not.toContain("switchUser");
    expect(memberMenu).not.toContain("sign in as");
    expect(memberMenu).toContain("signOut()");
  });

  it("takes the role from the account, not from what the browser saved", () => {
    const liz = {
      key: "liz",
      name: "Liz Tran",
      email: "elizabetht@exhibithappy.com",
      role: "Estimator" as const,
    };
    expect(mergeMe({ key: "liz", role: "Admin", avatar: "photo" }, liz)).toMatchObject({
      role: "Estimator",
      avatar: "photo",
    });
    expect(mergeMe({ key: "alex", role: "Admin", avatar: "alex-photo" }, liz)).toMatchObject({
      key: "liz",
      role: "Estimator",
      avatar: "",
      avatars: { alex: "alex-photo" },
    });
  });
});

describe("Bypass login", () => {
  it("is never offered on the company's domains or the published address", () => {
    expect(bypassAllowed("estimating.exhibithappy.com")).toBe(false);
    expect(bypassAllowed("proposal.exhibithappy.com")).toBe(false);
    expect(bypassAllowed("ESTIMATING.exhibithappy.com")).toBe(false);
    expect(bypassAllowed("estimatinghub.lovable.app")).toBe(false);
    expect(bypassAllowed("project--14c89a6f-decc-48aa-97c0-3d1f2cea8c4f.lovable.app")).toBe(false);
  });

  it("stays on the Lovable preview addresses", () => {
    expect(bypassAllowed("id-preview--14c89a6f-decc-48aa-97c0-3d1f2cea8c4f.lovable.app")).toBe(
      true,
    );
    expect(bypassAllowed("id-preview-6--14c89a6f-decc-48aa-97c0-3d1f2cea8c4f.lovable.app")).toBe(
      true,
    );
    expect(bypassAllowed("preview--estimatinghub.lovable.app")).toBe(true);
    expect(bypassAllowed("project--14c89a6f-decc-48aa-97c0-3d1f2cea8c4f-dev.lovable.app")).toBe(
      true,
    );
    expect(bypassAllowed("localhost")).toBe(true);
  });

  it("is not fooled by a look-alike address", () => {
    expect(bypassAllowed("id-preview--x.lovable.app.evil.com")).toBe(false);
    expect(bypassAllowed("id-preview--x.exhibithappy.com")).toBe(false);
    expect(bypassAllowed("evil-lovable.app")).toBe(false);
    expect(bypassAllowed("a.b.c.lovable.app")).toBe(false);
  });
});

describe("changing a password", () => {
  it("needs the current password, 8 characters, a matching repeat and a new value", () => {
    expect(passwordProblem("", "longenough1", "longenough1")).toBe("Enter your current password.");
    expect(passwordProblem("old-one-1", "short", "short")).toBe("Use at least 8 characters.");
    expect(passwordProblem("old-one-1", "longenough1", "longenough2")).toBe(
      "The two new passwords don’t match.",
    );
    expect(passwordProblem("old-one-1", "old-one-1", "old-one-1")).toBe(
      "Choose a password different from your current one.",
    );
    expect(passwordProblem("old-one-1", "longenough1", "longenough1")).toBeNull();
  });
});
