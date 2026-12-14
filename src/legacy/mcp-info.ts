// What Settings > Claude & MCP draws (window.EH_mcp): the public overview page's own content,
// so the two cannot disagree. No account and no Hub data.
import { CONNECTOR_NAME, MCP_ADDRESS, NEVER, TOOL_GROUPS, fileSize } from "@/lib/mcp-overview/catalog";
import plugins from "@/lib/mcp-overview/plugins.json";

export const mcpInfo = () => ({
  address: MCP_ADDRESS,
  name: CONNECTOR_NAME,
  never: [...NEVER],
  groups: TOOL_GROUPS.map((g) => ({
    title: g.title,
    about: g.about,
    tools: g.tools.map((t) => ({ title: t.title, does: t.does, writes: t.writes })),
  })),
  plugins: plugins.map((p) => ({
    name: p.name,
    file: p.file,
    for: p.for,
    version: p.version,
    size: fileSize(p.bytes),
    skills: p.skills.map((s) => ({ title: s.title })),
  })),
});

export function installMcpInfo(): void {
  (window as unknown as { EH_mcp: unknown }).EH_mcp = mcpInfo();
}
