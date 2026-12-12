// Settings > Sign-in > Change password. The prototype's button calls window.EH_changePassword;
// this is the form it opens, drawn with the prototype's own pop-up classes. It sits on <body>,
// outside #layer, because the prototype redraws #layer on every render.
import { supabase } from "@/integrations/supabase/client";

import { MIN_PASSWORD, OWN_PASSWORD_MARK, passwordProblem } from "./auth-rules";

const ID = "ehpw";
const CLOSE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';

const FORM = `<div class="modal sm" role="dialog" aria-modal="true" aria-labelledby="${ID}-t">
  <div class="mhead"><h2 id="${ID}-t">Change password</h2><button type="button" class="xbtn" data-close aria-label="Close" title="Close">${CLOSE}</button></div>
  <form class="mbody" novalidate style="display:grid;gap:14px">
    <p class="mut" style="margin:0">For <b data-email></b>. You stay signed in on this computer.</p>
    <div class="kv2">
      <label class="lbl" for="${ID}-cur">Current password</label><input class="in" id="${ID}-cur" type="password" autocomplete="current-password">
      <label class="lbl" for="${ID}-new">New password</label><input class="in" id="${ID}-new" type="password" autocomplete="new-password" placeholder="At least ${MIN_PASSWORD} characters">
      <label class="lbl" for="${ID}-rep">Repeat new password</label><input class="in" id="${ID}-rep" type="password" autocomplete="new-password">
    </div>
    <label class="chk"><input type="checkbox" data-show> <span>Show passwords</span></label>
    <p data-msg role="alert" hidden style="margin:0;font-size:13px;color:var(--eh-danger-ink)"></p>
    <div style="display:flex;gap:8px;justify-content:flex-end">
      <button type="button" class="btn" data-close>Cancel</button>
      <button type="submit" class="btn primary">Save password</button>
    </div>
  </form>
</div>`;

function failure(error: { message: string; code?: string | undefined }): string {
  const text = `${error.code ?? ""} ${error.message}`;
  if (/current.?password|invalid.?credentials|incorrect/i.test(text))
    return "Your current password isn’t right.";
  if (/same.?password|different from the old/i.test(text))
    return "Choose a password different from your current one.";
  if (/weak|pwned|breach/i.test(text))
    return "That password is too easy to guess or has appeared in a data breach. Choose another.";
  if (/session|jwt|not.?authenticated/i.test(text))
    return "Your session has ended. Sign in again, then change your password.";
  return "That didn’t go through. Try again.";
}

export function openChangePassword(email: string, toast: (message: string) => void): void {
  if (document.getElementById(ID)) return;
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const scrim = document.createElement("div");
  scrim.id = ID;
  scrim.className = "mscrim";
  scrim.innerHTML = FORM;
  const one = <T extends Element>(selector: string): T => {
    const found = scrim.querySelector<T>(selector);
    if (!found) throw new Error(`Change password form: ${selector} missing`);
    return found;
  };
  const form = one<HTMLFormElement>("form");
  const current = one<HTMLInputElement>(`#${ID}-cur`);
  const next = one<HTMLInputElement>(`#${ID}-new`);
  const repeat = one<HTMLInputElement>(`#${ID}-rep`);
  const show = one<HTMLInputElement>("[data-show]");
  const message = one<HTMLElement>("[data-msg]");
  const save = one<HTMLButtonElement>('button[type="submit"]');
  one<HTMLElement>("[data-email]").textContent = email;
  let saving = false;

  const close = (): void => {
    // The typed passwords go with the form.
    scrim.remove();
    opener?.focus();
  };
  const say = (text: string): void => {
    message.textContent = text;
    message.hidden = !text;
  };

  scrim.addEventListener("mousedown", (event) => {
    if (event.target === scrim && !saving) close();
  });
  scrim.querySelectorAll("[data-close]").forEach((button) =>
    button.addEventListener("click", () => {
      if (!saving) close();
    }),
  );
  // Keys stay in the form: the prototype's own shortcuts must not fire behind it.
  scrim.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape" && !saving) {
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const stops = [...scrim.querySelectorAll<HTMLElement>("button, input")];
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  show.addEventListener("change", () => {
    const type = show.checked ? "text" : "password";
    for (const input of [current, next, repeat]) input.type = type;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (saving) return;
    const problem = passwordProblem(current.value, next.value, repeat.value);
    if (problem) {
      say(problem);
      return;
    }
    saving = true;
    save.disabled = true;
    save.textContent = "Saving";
    say("");
    void supabase.auth
      .updateUser({
        password: next.value,
        current_password: current.value,
        // A password of their own: "Set your own password" is not asked after this.
        data: { [OWN_PASSWORD_MARK]: false },
      })
      .then(({ error }) => {
        if (error) {
          say(failure(error));
          return;
        }
        close();
        toast("Password changed.");
      })
      .catch((error: unknown) => {
        console.error(error);
        say("That didn’t go through. Try again.");
      })
      .finally(() => {
        saving = false;
        save.disabled = false;
        save.textContent = "Save password";
      });
  });

  document.body.appendChild(scrim);
  current.focus();
}
