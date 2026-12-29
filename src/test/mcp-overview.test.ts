// The public MCP overview page must describe the server as it is: every tool, by its real
// name and title, marked as writing only when it can; and every plugin file as it is served.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { ALL_TOOLS, MCP_ADDRESS, TOOL_GROUPS, fileSize } from "../lib/mcp-overview/catalog";
import plugins from "../lib/mcp-overview/plugins.json";
import { mcpInfo } from "../legacy/mcp-info";

type ManifestTool = { name: string; title: string; annotations?: { readOnlyHint?: boolean } };
const manifest = JSON.parse(readFileSync(".lovable/mcp/manifest.json", "utf8")) as {
  mcp: { tools: ManifestTool[] };
};
const served = manifest.mcp.tools;
// The tool files themselves, so a tool added before the manifest is rebuilt is still caught.
const registered = readdirSync("src/lib/mcp/tools")
  .map((file) => /name:\s*["']([a-z_]+)["']/.exec(readFileSync(`src/lib/mcp/tools/${file}`, "utf8"))?.[1])
  .filter((name): name is string => Boolean(name));

describe("MCP overview page", () => {
  it("lists every tool the server has, once, and no other", () => {
    const shown = ALL_TOOLS.map((tool) => tool.name).sort();
    expect(shown).toEqual([...registered].sort());
    expect(shown).toEqual(served.map((tool) => tool.name).sort());
    expect(new Set(shown).size).toBe(shown.length);
  });

  it("shows each tool's own title, and marks it as saving only when it can", () => {
    for (const tool of served) {
      const entry = ALL_TOOLS.find((item) => item.name === tool.name);
      expect(entry?.title, tool.name).toBe(tool.title);
      expect(entry?.writes, tool.name).toBe(tool.annotations?.readOnlyHint !== true);
    }
  });

  it("gives every tool a description and every group a tool", () => {
    for (const group of TOOL_GROUPS) expect(group.tools.length, group.id).toBeGreaterThan(0);
    for (const tool of ALL_TOOLS) expect(tool.does.length, tool.name).toBeGreaterThan(20);
  });

  it("Settings > Claude & MCP shows the same tools and plugins as the page", () => {
    const info = mcpInfo();
    expect(info.address).toBe(MCP_ADDRESS);
    expect(info.groups.flatMap((g) => g.tools.map((t) => t.title))).toEqual(ALL_TOOLS.map((t) => t.title));
    expect(info.plugins.map((p) => p.file)).toEqual(plugins.map((p) => p.file));
    const app = readFileSync("public/legacy/hub-app.js", "utf8");
    // Under Workspace, so every team member has it, not only admins.
    expect(app).toMatch(/\['Workspace', \[[^\n]*\['mcp','Claude & MCP'/);
  });

  it("describes the plugin files exactly as they are served", () => {
    const files = readdirSync("public/downloads").filter((file) => file.endsWith(".plugin"));
    expect(plugins.map((plugin) => plugin.file).sort()).toEqual(files.sort());
    for (const plugin of plugins) {
      const raw = readFileSync(`public/downloads/${plugin.file}`);
      expect(plugin.bytes, plugin.file).toBe(raw.length);
      expect(plugin.sha256, plugin.file).toBe(createHash("sha256").update(raw).digest("hex"));
      expect(plugin.skills.length, plugin.file).toBeGreaterThan(0);
    }
  });

  it("names only tools that exist in every skill", () => {
    const names = new Set(ALL_TOOLS.map((tool) => tool.name));
    for (const plugin of plugins)
      for (const skill of plugin.skills)
        for (const tool of skill.tools) expect(names.has(tool), `${skill.name}: ${tool}`).toBe(true);
  });

  it("gives the connector address on the estimating domain", () => {
    expect(MCP_ADDRESS).toBe("https://estimating.exhibithappy.com/mcp");
  });

  it("writes file sizes for people", () => {
    expect(fileSize(16104)).toBe("16 KB");
    expect(fileSize(900)).toBe("900 bytes");
  });
});
