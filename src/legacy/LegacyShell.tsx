import { useEffect } from "react";

import { loadLegacy } from "./loader";

// Renders nothing: #shell and #layer belong to the legacy scripts, not to React.
export function LegacyShell() {
  useEffect(() => {
    loadLegacy().catch((error: unknown) => {
      console.error(error);
    });
  }, []);
  return null;
}
