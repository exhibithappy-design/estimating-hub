// The server side of the app's emails, run against made-up rows: who is sent what, that an
// event is told once, and that nobody but Alex is emailed while that rule holds.
import { beforeEach, describe, expect, it, vi, onTestFinished } from "vitest";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const sent: { template: string; to: string; data: Row; key: string }[] = [];

vi.mock("@/lib/push.server", () => ({ dispatchPush: vi.fn(async () => undefined) }));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    let rows = [...(db[table] ?? [])];
    const q = {
      select: () => q,
      is: (col:string,value:unknown)=>{rows=rows.filter(r=>(r[col]??null)===value);return q;},
      order: () => q,
      limit: () => q,
      range: (a:number,b:number) => Promise.resolve({data:rows.slice(a,b+1),error:null}),
      eq: (col: string, value: unknown) => {
        rows = rows.filter((r) => r[col] === value);
        return q;
      },
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      insert: (row: Row) => {
        (db[table] ??= []).push(row);
        return Promise.resolve({ error: null });
      },
      then: (done: (v: { data: Row[]; error: null }) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(done),
    };
    return q;
  };
  return { supabaseAdmin: { from } };
});
vi.mock("@/lib/email-templates/send-email", () => ({
  sendTemplateEmail: (
    template: string,
    to: string,
    o: { templateData: Row; idempotencyKey: string },
  ) => {
    sent.push({ template, to, data: o.templateData, key: o.idempotencyKey });
    return Promise.resolve({ sent: true });
  },
}));

const { clientConfirmed, needsApproval, roomPublished, roomsExpiring, showAssigned } =
  await import("@/lib/app-emails.server");

const ALEX = { id: "u-alex", name: "Alex Lancuba", admin: true };
const MELISSA = { id: "u-mel", name: "Melissa Hengst", admin: true };
const LIZ = { id: "u-liz", name: "Liz Tran", admin: false };
const SLUG = "sample-co-0101-k7m2pq9xwz";
const log = (): Row[] => (db["audit_log"] ?? []).filter((r) => r["table_name"] === "email");
const held = (i: number): unknown => (log()[i]?.["after"] as Row)["held"];

beforeEach(() => {
  sent.length = 0;
  db["audit_log"] = [];
  db["profiles"] = [
    { user_id: "u-alex", name: "Alex Lancuba", email: "alexl@exhibithappy.com", notify: {} },
    { user_id: "u-mel", name: "Melissa Hengst", email: "melissah@exhibithappy.com", notify: {} },
    { user_id: "u-liz", name: "Liz Tran", email: "elizabetht@exhibithappy.com", notify: {} },
  ];
  db["user_roles"] = [
    { user_id: "u-alex", role: "admin" },
    { user_id: "u-mel", role: "admin" },
    { user_id: "u-liz", role: "estimator" },
  ];
  db["contacts"] = [
    { dataset: "live", id: "c1", name: "Matt Biby", doc: { email: "matthewb@exhibithappy.com" } },
    { dataset: "live", id: "c2", name: "Kari Mills", doc: { email: "karim@exhibithappy.com" } },
    { dataset: "live", id: "c3", name: "Alex Lancuba", doc: { email: "alexl@exhibithappy.com" } },
  ];
  const project = {
    id: "p101",
    client: "Sample Co.",
    show: "CES 2027",
    est: "Liz Tran",
    brandRep: "Matt Biby",
    am: "Kari Mills",
    designer: "Alex Lancuba",
    due: "2026-12-18",
    p2e: { date: "2026-12-15" },
    contact: "Sample Contact, Marketing Director, marketing@example.com",
  };
  db["projects"] = [
    { dataset: "live", id: "p101", doc: project, updated_at: "2026-12-12T20:00:00Z" },
    { dataset: "sample", id: "p900", doc: { ...project, id: "p900" }, updated_at: "x" },
  ];
  db["workbooks"] = [
    {
      dataset: "live",
      id: "w2",
      status: "draft",
      project_id: "p101",
      doc: { vno: 2, job: { showOpen: "2027-01-06" }, deal: { note: "Slow month, matched 2026." } },
    },
  ];
  db["rooms"] = [
    {
      dataset: "live",
      slug: SLUG,
      concept: "",
      project_id: "p101",
      valid_until: "2026-12-15",
      head: { client: "Sample Co.", show: "CES 2027" },
      body: { pub: { at: "2026-12-10T18:00:00Z", by: "Liz Tran", n: 1 }, wb: {} },
      confirmed: null,
    },
  ];
});

describe("the app's emails, from the server", () => {
  it("show assigned: for the estimator, held while only Alex may be emailed, and logged once", async () => {
    await showAssigned("p101", MELISSA);
    expect(sent).toEqual([]);
    expect(held(0)).toEqual([{ name: "Liz Tran", why: "held" }]);
    await showAssigned("p101", MELISSA);
    expect(log()).toHaveLength(1);
    // Someone who takes a show themselves is not told, and the sample set tells nobody.
    expect((await showAssigned("p101", LIZ)).why).toBe("nobody to tell");
    expect((await showAssigned("p900", MELISSA)).why).toBe("no such show");
  });

  it("needs approval: every admin but the one who priced it, with the saved reason, once per price", async () => {
    await needsApproval({ versionId: "w2", quoted: 118400, lowest: 124950 }, LIZ);
    expect(sent.map((s) => [s.template, s.to])).toEqual([
      ["needs-approval", "alexl@exhibithappy.com"],
    ]);
    expect(sent[0]?.data).toMatchObject({
      show: "CES 2027",
      quoted: "$118,400.00",
      lowest: "$124,950.00",
      month: "January 2027",
      reason: "Slow month, matched 2026.",
      link: "https://estimating.exhibithappy.com/#wb-w2-deal",
    });
    expect(sent[0]?.key).not.toContain("@");
    expect(held(0)).toEqual([{ name: "Melissa Hengst", why: "held" }]);
    await needsApproval({ versionId: "w2", quoted: 118400, lowest: 124950 }, LIZ);
    expect(sent).toHaveLength(1);
    // A new price asks again; a price at or above the lowest never asks.
    await needsApproval({ versionId: "w2", quoted: 117000, lowest: 124950 }, LIZ);
    expect(sent).toHaveLength(2);
    expect(
      (await needsApproval({ versionId: "w2", quoted: 125000, lowest: 124950 }, LIZ)).sent,
    ).toBe(0);
  });

  it("needs approval: waits for the reason, and respects the admin's switch", async () => {
    (db["workbooks"]?.[0]?.["doc"] as Row)["deal"] = { note: " " };
    expect(
      (await needsApproval({ versionId: "w2", quoted: 118400, lowest: 124950 }, LIZ)).why,
    ).toBe("no reason yet");
    expect(log()).toHaveLength(0);
    (db["workbooks"]?.[0]?.["doc"] as Row)["deal"] = { note: "Renewal." };
    (db["profiles"]?.[0] as Row)["notify"] = { em_approval: false };
    await needsApproval({ versionId: "w2", quoted: 118400, lowest: 124950 }, LIZ);
    expect(sent).toEqual([]);
    expect(held(0)).toContainEqual({ name: "Alex Lancuba", why: "off" });
  });

  it("room published: brand rep, account manager and designer, with the room link", async () => {
    await roomPublished("p101", LIZ);
    expect(sent.map((s) => s.to)).toEqual(["alexl@exhibithappy.com"]);
    expect(sent[0]?.data).toMatchObject({
      client: "Sample Co.",
      validUntil: "Dec 15, 2026",
      link: `https://proposal.exhibithappy.com/${SLUG}`,
      update: false,
    });
    expect(held(0)).toEqual([
      { name: "Matt Biby", why: "held" },
      { name: "Kari Mills", why: "held" },
    ]);
    await roomPublished("p101", LIZ);
    expect(sent).toHaveLength(1);
  });

  it("client confirmed: estimator, brand rep and account manager; never the client", async () => {
    // The room in this test is valid until Dec 15 2026; the check runs on a day before that.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T20:00:00Z"));
    onTestFinished(() => void vi.useRealTimers());
    expect((await clientConfirmed(SLUG, "")).why).toBe("nothing confirmed");
    (db["rooms"]?.[0] as Row)["confirmed"] = {
      sel: { s1: "o2" },
      at: "2026-12-12",
      total: 112640.25,
      names: ["Flooring: Rental carpet"],
      by: "The client",
    };
    await clientConfirmed(SLUG, "");
    expect(sent).toEqual([]);
    expect(held(0)).toEqual([
      { name: "Liz Tran", why: "held" },
      { name: "Matt Biby", why: "held" },
      { name: "Kari Mills", why: "held" },
    ]);
    expect(JSON.stringify(log())).not.toContain("example.com");
    expect((await clientConfirmed("not-a-room", "")).sent).toBe(0);
  });

  it("room expiring: one email per room, exactly three days before", async () => {
    (db["projects"]?.[0]?.["doc"] as Row)["brandRep"] = "Alex Lancuba";
    expect((await roomsExpiring(new Date("2026-12-11T20:00:00Z"))).why).toBe("none due");
    await roomsExpiring(new Date("2026-12-12T20:00:00Z"));
    expect(sent.map((s) => [s.template, s.to])).toEqual([
      ["room-expiring", "alexl@exhibithappy.com"],
    ]);
    expect(sent[0]?.data).toMatchObject({
      validUntil: "Dec 15, 2026",
      link: "https://estimating.exhibithappy.com/#project-p101",
    });
    await roomsExpiring(new Date("2026-12-12T23:00:00Z"));
    expect(sent).toHaveLength(1);
  });
});

it('deleted projects never produce an assignment email',async()=>{db['projects']![0]!['deleted_at']='2026-12-29';await showAssigned('p101',ALEX);expect(sent).toHaveLength(0);});
