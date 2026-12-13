import { useEffect } from "react";

import { loadLegacy } from "./loader";
import { installPwa } from "./pwa";

// Renders nothing: #shell and #layer belong to the legacy scripts, not to React.
export function LegacyShell() {
  useEffect(() => {
    installPwa();
    loadLegacy().catch((error: unknown) => {
      console.error(error);
    });
  }, []);
  return null;
}
