// The head every public page shares: the prototype's own stylesheets, as plain links, and a
// request to search engines not to list the page.
export function publicHead(title: string, description: string) {
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: "/legacy/hub-1.css" },
      { rel: "stylesheet", href: "/legacy/hub-2.css" },
      { rel: "stylesheet", href: "/legacy/hub-3.css" },
      { rel: "stylesheet", href: "/legacy/hub-4.css" },
    ],
  };
}
