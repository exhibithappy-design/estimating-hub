import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

// The same decoded logo files the sign-in screen carries (see assets/manifest.json).
import logoDark from "../../assets/19-auth-logo.svg";
import logoLight from "../../assets/20-auth-logo.svg";
import { authPageLinks } from "../legacy/auth-page-links";
import {
  ALL_TOOLS,
  ALWAYS,
  CONNECTOR_NAME,
  MCP_ADDRESS,
  NEVER,
  TOOL_GROUPS,
  fileSize,
} from "../lib/mcp-overview/catalog";
import plugins from "../lib/mcp-overview/plugins.json";

const TITLE = "Claude and the Estimating Hub · Exhibit Happy";
const ABOUT =
  "What Claude can do in the Exhibit Happy Estimating Hub, how to connect it, and the plugins to install.";

// Public, signed in or not: it reads no account and no Hub data, only what is written in
// src/lib/mcp-overview/. Styled by the legacy stylesheets' own colours and type plus
// public/mcp-overview.css, never Tailwind.
export const Route = createFileRoute("/mcp-overview")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: ABOUT },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: ABOUT },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [...authPageLinks, { rel: "stylesheet", href: "/mcp-overview.css?v=3" }],
  }),
  component: McpOverview,
});

const skillCount = plugins.reduce((sum, plugin) => sum + plugin.skills.length, 0);
const writeCount = ALL_TOOLS.filter((tool) => tool.writes).length;

function prettyDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[month - 1] ?? ""} ${day}, ${year}`;
}

function CopyAddress() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <div className="mo-addr">
      <code>{MCP_ADDRESS}</code>
      <button
        type="button"
        className="mo-btn"
        onClick={() => {
          void navigator.clipboard.writeText(MCP_ADDRESS).then(() => setCopied(true));
        }}
      >
        {copied ? "Copied" : "Copy address"}
      </button>
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4v11" />
      <path d="m7 11 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function McpOverview() {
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
    <div className="mo">
      <header className="mo-top">
        <a href="/" aria-label="Estimating Hub">
          <img className="mo-logo mo-logo-l" src={logoLight} alt="Exhibit Happy by Steelhead" />
          <img className="mo-logo mo-logo-d" src={logoDark} alt="Exhibit Happy by Steelhead" />
        </a>
        <nav aria-label="On this page">
          <a href="#setup">Set up</a>
          <a href="#plugins">Plugins</a>
          <a href="#rules">Ground rules</a>
          <a href="#tools">Tools</a>
        </nav>
        <a className="mo-btn" href="/">
          Open the Hub
        </a>
      </header>

      <main>
        <section className="mo-hero">
          <p className="mo-eyebrow">Estimating Hub connector</p>
          <h1>Claude and the Estimating Hub</h1>
          <p className="mo-lead">
            Connect Claude to the Hub and ask it to read the queue, explain a price, check a
            workbook before it locks, or fill a draft from a P2E or Blake’s export. It works as
            you, with your access, and every change is shown to you before it saves.
          </p>
          <dl className="mo-stats">
            <div>
              <dt>{ALL_TOOLS.length}</dt>
              <dd>tools</dd>
            </div>
            <div>
              <dt>{ALL_TOOLS.length - writeCount}</dt>
              <dd>read only</dd>
            </div>
            <div>
              <dt>{writeCount}</dt>
              <dd>save after a preview</dd>
            </div>
            <div>
              <dt>{skillCount}</dt>
              <dd>
                skills in {plugins.length} {plugins.length === 1 ? "plugin" : "plugins"}
              </dd>
            </div>
          </dl>
        </section>

        <section id="setup" className="mo-sec">
          <h2>Set up</h2>
          <ol className="mo-steps">
            <li>
              <h3>Add the connector</h3>
              <p>
                Your Claude admin adds a custom connector named “{CONNECTOR_NAME}” for the
                company, with this address. This is done once for everyone.
              </p>
              <CopyAddress />
            </li>
            <li>
              <h3>Connect and sign in</h3>
              <p>
                In Claude, connect {CONNECTOR_NAME} and sign in with your own Estimating Hub email
                and password. You do this once.
              </p>
            </li>
            <li>
              <h3>Install the plugin</h3>
              <p>
                Download the plugin below and add it to Claude. Every estimator installs the first
                one. Admins install both.
              </p>
            </li>
          </ol>
        </section>

        <section id="plugins" className="mo-sec">
          <h2>Plugins</h2>
          <p className="mo-sub">
            A plugin is a set of skills: written instructions that tell Claude how we do a job
            here, and which Hub tools to use for it.
          </p>
          <div className="mo-plugins">
            {plugins.map((plugin) => (
              <article className="mo-plugin" key={plugin.name}>
                <div className="mo-plugin-head">
                  <div>
                    <h3>{plugin.name}</h3>
                    <p className="mo-meta">
                      Version {plugin.version}
                      {plugin.date ? `, ${prettyDate(plugin.date)}` : ""} · {plugin.skills.length}{" "}
                      skills · {fileSize(plugin.bytes)}
                    </p>
                  </div>
                  <a
                    className="mo-btn mo-btn-p"
                    href={`/downloads/${plugin.file}`}
                    download={plugin.file}
                  >
                    <DownloadIcon />
                    Download
                  </a>
                </div>
                {plugin.for ? <p className="mo-for">For {plugin.for}</p> : null}
                <p>{plugin.description}</p>
                <ul className="mo-skills">
                  {plugin.skills.map((skill) => (
                    <li key={skill.name}>
                      <h4>{skill.title}</h4>
                      <p>{skill.what}</p>
                      {skill.asks.length ? (
                        <p className="mo-asks">
                          Say:{" "}
                          {skill.asks.map((ask, index) => (
                            <span key={ask}>
                              {index ? ", " : ""}“{ask}”
                            </span>
                          ))}
                        </p>
                      ) : null}
                      {skill.tools.length ? (
                        <p className="mo-uses">
                          {skill.tools.map((tool) => (
                            <a key={tool} href={`#tool-${tool}`}>
                              <code>{tool}</code>
                            </a>
                          ))}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
          <p className="mo-note">
            Installing the admin plugin does not make anyone an admin. The Hub checks each
            person’s role on every call, so an estimator who runs an admin skill sees only their
            own work.
          </p>
        </section>

        <section id="rules" className="mo-sec">
          <h2>Ground rules</h2>
          <div className="mo-rules">
            <ul className="mo-always">
              {ALWAYS.map((rule) => (
                <li key={rule.title}>
                  <h3>{rule.title}</h3>
                  <p>{rule.text}</p>
                </li>
              ))}
            </ul>
            <aside className="mo-never">
              <h3>What Claude never does</h3>
              <ul>
                {NEVER.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>There are no tools for these, on purpose. They stay with people, in the app.</p>
            </aside>
          </div>
        </section>

        <section id="tools" className="mo-sec">
          <h2>All {ALL_TOOLS.length} tools</h2>
          <p className="mo-sub">
            You don’t call these yourself. Ask Claude in plain words and it picks the tool. Live
            data is used unless you say you are practicing on sample data.
          </p>
          {TOOL_GROUPS.map((group) => (
            <div className="mo-group" key={group.id}>
              <div className="mo-group-head">
                <h3>{group.title}</h3>
                <p>{group.about}</p>
              </div>
              <ul className="mo-tools">
                {group.tools.map((tool) => (
                  <li key={tool.name} id={`tool-${tool.name}`}>
                    <div className="mo-tool-head">
                      <h4>{tool.title}</h4>
                      <span className={tool.writes ? "mo-tag mo-tag-w" : "mo-tag"}>
                        {tool.writes ? "Previews, then saves" : "Read only"}
                      </span>
                    </div>
                    <p>{tool.does}</p>
                    <code>{tool.name}</code>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </main>

      <footer className="mo-foot">
        <p>
          Questions about the rules and skills go to Melissa Hengst, connector access to Adam
          Forbes, and the Hub itself to Alex Lancuba.
        </p>
        <p>Exhibit Happy by Steelhead</p>
      </footer>
    </div>
  );
}
