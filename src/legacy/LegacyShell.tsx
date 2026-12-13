import { useEffect } from "react";

import { loadLegacy } from "./loader";
import { installPwa } from "./pwa";

// Renders nothing: #shell and #layer belong to the legacy scripts, not to React.
export function LegacyShell() {
  useEffect(() => {
    // An old #capacity- link is only passing through to the public page: nothing is installed.
    if (!window.location.hash.startsWith("#capacity-")) installPwa();
    loadLegacy().catch((error: unknown) => {
      console.error(error);
    });
  }, []);
  return null;
}
