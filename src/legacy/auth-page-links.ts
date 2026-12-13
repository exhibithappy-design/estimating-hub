import { legacyStyleLinks } from "./files";

/** Head links for a React page that must look like the prototype's sign-in screen. */
export const authPageLinks = [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
  },
  ...legacyStyleLinks(),
];
