import { describe, expect, it } from "vitest";

import {
  belowLowest,
  daysAfter,
  dayText,
  EMAIL_TEAM,
  heldWhy,
  jobTeam,
  moneyText,
  monthText,
  newlyAssigned,
  recipients,
  roomTarget,
  type Person,
} from "@/lib/app-email-rules";

const person = (over: Partial<Person>): Person => ({
  ref: "u1",
  name: "Liz Tran",
  email: "elizabetht@exhibithappy.com",
  account: true,
  admin: false,
  notify: {},
  ...over,
});
const alex = person({
  ref: "u0",
  name: "Alex Lancuba",
  email: "alexl@exhibithappy.com",
  admin: true,
});

describe("who an app email goes to", () => {
  it("respects the person's toggle in Settings > Notifications", () => {
    expect(heldWhy(person({}), "assigned", null)).toBeNull();
    expect(heldWhy(person({ notify: { em_assigned: false } }), "assigned", null)).toBe("off");
    // One toggle turns off one email, not the others.
    expect(heldWhy(person({ notify: { em_assigned: false } }), "expiring", null)).toBeNull();
  });

  it("never goes to a client or any address outside the company", () => {
    expect(heldWhy(person({ email: "marketing@example.com" }), "confirmed", null)).toBe(
      "not-company",
    );
    expect(heldWhy(person({ email: "someone@exhibithappy.com.evil.test" }), "room", null)).toBe(
      "not-company",
    );
    expect(heldWhy(person({ email: "" }), "room", null)).toBe("no-email");
  });

  it("goes to nobody but Alex until he says so", () => {
    expect(heldWhy(person({}), "assigned")).toBe("held");
    expect(heldWhy(alex, "approval")).toBeNull();
  });

  it("sends one email per address", () => {
    const twice = recipients("room", [alex, { ...alex, ref: "c-9", account: false }, null], null);
    expect(twice.send.map((p) => p.ref)).toEqual(["u0"]);
    const mixed = recipients("confirmed", [
      alex,
      person({}),
      person({
        ref: "u2",
        name: "Off",
        email: "off@exhibithappy.com",
        notify: { em_confirmed: false },
      }),
    ]);
    expect(mixed.send.map((p) => p.name)).toEqual(["Alex Lancuba"]);
    expect(mixed.held).toEqual([
      { name: "Liz Tran", why: "held" },
      { name: "Off", why: "off" },
    ]);
  });

  it("picks the people Alex named for each email", () => {
    expect(EMAIL_TEAM.assigned).toEqual(["estimator"]);
    expect(EMAIL_TEAM.room).toEqual(["brandRep", "accountManager", "designer"]);
    expect(EMAIL_TEAM.confirmed).toEqual(["estimator", "brandRep", "accountManager"]);
    expect(EMAIL_TEAM.expiring).toEqual(["estimator", "brandRep"]);
    expect(
      jobTeam({ est: "Unassigned", brandRep: "Matt Biby", rep: "Kari Mills", designer: "" }),
    ).toEqual({
      estimator: "",
      brandRep: "Matt Biby",
      accountManager: "Kari Mills",
      designer: "",
    });
  });
});

describe("when an app email is due", () => {
  it("tells a newly assigned estimator, not one who took the show or kept it", () => {
    expect(newlyAssigned("Unassigned", "Liz Tran", "Melissa Hengst")).toBe("Liz Tran");
    expect(newlyAssigned(undefined, "Liz Tran", "Melissa Hengst")).toBe("Liz Tran");
    expect(newlyAssigned("Liz Tran", "Liz Tran", "Melissa Hengst")).toBeNull();
    expect(newlyAssigned("Naomi Maggio", "Liz Tran", "Liz Tran")).toBeNull();
    expect(newlyAssigned("Liz Tran", "Unassigned", "Melissa Hengst")).toBeNull();
  });

  it("asks for approval only below the month's lowest, as the Deal step does", () => {
    expect(belowLowest(118400, 124950)).toBe(true);
    expect(belowLowest(124950, 124950)).toBe(false);
    expect(belowLowest(124949.75, 124950)).toBe(false);
    expect(belowLowest(Number.NaN, 124950)).toBe(false);
  });

  it("reminds three days before the valid-until date", () => {
    expect(daysAfter("2026-12-12", 3)).toBe("2026-12-15");
    expect(daysAfter("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("what an app email says", () => {
  it("writes dates and money the way the app does", () => {
    expect(dayText("2026-12-18")).toBe("Dec 18, 2026");
    expect(dayText("")).toBe("");
    expect(monthText("2027-01-06")).toBe("January 2027");
    expect(moneyText(41015.86)).toBe("$41,015.86");
    expect(moneyText(undefined)).toBe("");
  });

  it("links someone with an account to the show, anyone else to the room", () => {
    expect(roomTarget(person({}), "p101", "sample-co-0101-abc")).toEqual({
      link: "https://estimating.exhibithappy.com/#project-p101",
      linkLabel: "Open the show",
    });
    expect(roomTarget(person({ account: false }), "p101", "sample-co-0101-abc")).toEqual({
      link: "https://proposal.exhibithappy.com/sample-co-0101-abc",
      linkLabel: "Open the proposal room",
    });
  });
});

describe("opting out stays in the app", () => {
  it("sends nothing to a person whose Emails switch is off in Cross-department", async () => {
    const designer = person({ ref: "c-9", account: false, emailsOff: true });
    expect(heldWhy(designer, "room", null)).toBe("off");
    expect(heldWhy({ ...designer, emailsOff: false }, "room", null)).toBeNull();
  });
  it("says why the email came, naming the show", async () => {
    const { whyLine } = await import("@/lib/app-email-rules");
    expect(whyLine("room", "CES 2027")).toBe(
      "You're getting this because you're on the job team for CES 2027.",
    );
    expect(whyLine("approval", "CES 2027")).toMatch(/you're an admin/);
  });
});

describe("the email service's unsubscribe link", () => {
  it("is left off only the approval request and the client's confirmation", async () => {
    const { EMAIL_ESSENTIAL } = await import("@/lib/app-email-rules");
    expect(EMAIL_ESSENTIAL).toEqual({
      assigned: false,
      approval: true,
      room: false,
      confirmed: true,
      expiring: false,
    });
  });
});
