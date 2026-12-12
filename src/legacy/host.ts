import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/** The host this page is being served on, on the server and in the browser alike. */
export const requestHost = createIsomorphicFn()
  .server(() => new URL(getRequest().url).hostname.toLowerCase())
  .client(() => window.location.hostname.toLowerCase());
