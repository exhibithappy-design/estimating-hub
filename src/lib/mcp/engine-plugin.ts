// Build step for the MCP server only: the prototype's own script, wrapped as a function the
// server can call. Workers cannot evaluate script text at run time, so the wrapping happens
// when the app is built. public/legacy/hub-app.js itself is read, never written.
//
// Three changes are made to the copy, and each must apply or the build fails:
//   1. the `const TODAY = '…';` line takes the date the caller passes in;
//   2. the inline image payloads are dropped (the server draws nothing);
//   3. the data-only bridge (engine-bridge.js) is appended inside the same scope.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

import { ENGINE_PARAMS } from "./engine-names";

const ID = "virtual:hub-engine";
const RESOLVED = "\0" + ID;
const TODAY_LINE = /^const TODAY = '\d{4}-\d{2}-\d{2}';/m;
const IMAGE = /(data:[a-z]+\/[a-z0-9.+-]+;base64,)[A-Za-z0-9+/=]+/g;
export function engineSource(root: string): string {
  const script = readFileSync(path.join(root, "public/legacy/hub-app.js"), "utf8");
  const bridge = readFileSync(path.join(root, "src/lib/mcp/engine-bridge.js"), "utf8");
  if (script.match(new RegExp(TODAY_LINE.source, "gm"))?.length !== 1)
    throw new Error("hub-app.js: expected exactly one `const TODAY = '…';` line");
  const body = script.replace(TODAY_LINE, "const TODAY = __ehToday;").replace(IMAGE, "$1");
  return `export default function bootHubEngine(${ENGINE_PARAMS.join(", ")}) {\n${body}\n${bridge}\n}\n`;
}

export function hubEnginePlugin(): Plugin {
  let root = process.cwd();
  return {
    name: "eh-hub-engine",
    configResolved(config) {
      root = config.root;
    },
    // In the preview, an edit to either source file must reach the next call.
    handleHotUpdate({ file, server }) {
      if (!file.endsWith("public/legacy/hub-app.js") && !file.endsWith("mcp/engine-bridge.js"))
        return;
      for (const env of Object.values(server.environments)) {
        const mod = env.moduleGraph.getModuleById(RESOLVED);
        if (mod) env.moduleGraph.invalidateModule(mod);
      }
    },
    resolveId(id) {
      return id === ID ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      this.addWatchFile(path.join(root, "public/legacy/hub-app.js"));
      this.addWatchFile(path.join(root, "src/lib/mcp/engine-bridge.js"));
      return engineSource(root);
    },
  };
}
