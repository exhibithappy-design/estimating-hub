import { useEffect, type ReactNode } from "react";

// The same decoded files the sign-in screen carries inline (see assets/manifest.json).
import logoDark from "../../assets/19-auth-logo.svg";
import logoLight from "../../assets/20-auth-logo.svg";
import slide from "../../assets/22-auth-slide.jpg";

/** Head links for a React page that must look like the prototype's sign-in screen. */
export const authPageLinks = [
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
  },
  { rel: "stylesheet", href: "/legacy/hub-1.css" },
  { rel: "stylesheet", href: "/legacy/hub-2.css" },
  { rel: "stylesheet", href: "/legacy/hub-3.css" },
  { rel: "stylesheet", href: "/legacy/hub-4.css" },
];

/** The sign-in screen's frame, drawn with its own classes from the legacy stylesheets. */
export function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    let theme = "dual";
    try {
      theme = localStorage.getItem("eh-pw-theme") || "dual";
    } catch {
      // keep the default
    }
    document.documentElement.setAttribute("data-eh", theme);
  }, []);
  return (
    <div className="auth">
      <div className="auth-l">
        <div className="auth-f">
          <img className="lgo lg-l" src={logoLight} alt="Exhibit Happy by Steelhead" />
          <img className="lgo lg-d" src={logoDark} alt="Exhibit Happy by Steelhead" />
          <h1>{title}</h1>
          {children}
        </div>
      </div>
      <div className="auth-r">
        <div className="slider">
          <img className="on" src={slide} alt="Exhibit Happy booth photography" />
        </div>
      </div>
    </div>
  );
}
