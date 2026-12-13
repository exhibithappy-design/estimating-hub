// Install support for the app, on its own domain only (see pwa-rules.ts): the manifest link,
// the service worker built by vite-plugin-pwa, and the "New version available" notice.
import { installHost, newerVersion, PIN_COOKIE, workerAllowed } from "./pwa-rules";

const WORKER = "/sw.js";
const CHECK_EVERY = 5 * 60 * 1000;

function linkManifest(): void {
  if (document.querySelector('link[rel="manifest"]')) return;
  const link = document.createElement("link");
  link.rel = "manifest";
  link.href = "/manifest.webmanifest";
  document.head.appendChild(link);
}

async function removeWorkers(): Promise<void> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  for (const registration of registrations) {
    const worker = registration.active ?? registration.waiting ?? registration.installing;
    if (worker && new URL(worker.scriptURL).pathname === WORKER) await registration.unregister();
  }
}

function showUpdate(): void {
  if (document.getElementById("ehUpdate")) return;
  const notice = document.createElement("div");
  notice.id = "ehUpdate";
  notice.className = "toast uptoast";
  notice.setAttribute("role", "status");
  const text = document.createElement("span");
  text.textContent = "New version available";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Reload";
  button.addEventListener("click", () => {
    // Let go of the version this browser was kept on, fetch the new worker, then start again.
    document.cookie = `${PIN_COOKIE}=; Max-Age=0; Path=/; Secure; SameSite=Lax`;
    button.disabled = true;
    void navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.update())
      .catch(() => undefined)
      .finally(() => window.location.reload());
  });
  notice.append(text, button);
  document.body.appendChild(notice);
}

async function workerFile(pinned: boolean): Promise<string | null> {
  try {
    const response = await fetch(WORKER, {
      cache: "no-store",
      credentials: pinned ? "same-origin" : "omit",
    });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

async function register(): Promise<void> {
  // Only a page that already ran under an older worker has a new version to reload into.
  const hadWorker = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadWorker) showUpdate();
  });
  const registration = await navigator.serviceWorker.register(WORKER, { scope: "/" });
  const check = (): void => {
    void registration.update().catch(() => undefined);
    void Promise.all([workerFile(true), workerFile(false)]).then(([mine, latest]) => {
      if (newerVersion(mine, latest)) showUpdate();
    });
  };
  window.setInterval(check, CHECK_EVERY);
  check();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  // The worker keeps only pages loaded after it took control, so the first visit adds itself.
  try {
    const cache = await caches.open(`workbox-runtime-${registration.scope}`);
    if (!(await cache.match(window.location.pathname))) await cache.add(window.location.pathname);
  } catch {
    // The page still works from the network.
  }
}

export function installPwa(): void {
  const hostname = window.location.hostname;
  if (installHost(hostname)) linkManifest();
  if (!("serviceWorker" in navigator)) return;
  const allowed = workerAllowed({
    built: import.meta.env.PROD,
    framed: window.self !== window.top,
    hostname,
    search: window.location.search,
  });
  const work = allowed ? register() : removeWorkers();
  work.catch((error: unknown) => console.error(error));
}
