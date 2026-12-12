// What the prototype's script expects to find around it, in the order the wrapped copy takes them.
export const ENGINE_PARAMS = [
  "window",
  "document",
  "localStorage",
  "location",
  "navigator",
  "setInterval",
  "setTimeout",
  "clearInterval",
  "clearTimeout",
  "__ehToday",
] as const;
