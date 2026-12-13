import { describe, expect, it } from "vitest";

import { installHost, newerVersion, workerAllowed } from "@/legacy/pwa-rules";

const at = { built: true, framed: false, hostname: "estimating.exhibithappy.com", search: "" };

describe("the app installs on estimating.exhibithappy.com only", () => {
  it("offers install on the app's own domain", () => {
    expect(installHost("estimating.exhibithappy.com")).toBe(true);
    expect(workerAllowed(at)).toBe(true);
  });
  it("never on the proposal domain, the Lovable addresses or a local copy", () => {
    for (const hostname of [
      "proposal.exhibithappy.com",
      "estimatinghub.lovable.app",
      "id-preview--14c89a6f-decc-48aa-97c0-3d1f2cea8c4f.lovable.app",
      "localhost",
    ]) {
      expect(installHost(hostname)).toBe(false);
      expect(workerAllowed({ ...at, hostname })).toBe(false);
    }
  });
  it("keeps no saved copy in a frame, in an unbuilt copy, or with ?sw=off", () => {
    expect(workerAllowed({ ...at, framed: true })).toBe(false);
    expect(workerAllowed({ ...at, built: false })).toBe(false);
    expect(workerAllowed({ ...at, search: "?sw=off" })).toBe(false);
  });
});

describe("a newly published version", () => {
  it("is noticed when the newest worker file differs from this browser's", () => {
    expect(newerVersion("v1", "v2")).toBe(true);
  });
  it("is not announced when they match or either could not be read", () => {
    expect(newerVersion("v1", "v1")).toBe(false);
    expect(newerVersion(null, "v2")).toBe(false);
    expect(newerVersion("v1", null)).toBe(false);
    expect(newerVersion("", "v2")).toBe(false);
  });
});
