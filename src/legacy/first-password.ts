// "Set your own password": shown once, right after the first sign-in with a password that was
// set for the person. It is drawn in the prototype's sign-in screen (#authgate), with that
// screen's own classes, before the app opens. The password just typed is held only here, in
// memory, because Cloud asks for the current password when a signed-in person changes it.
import { supabase } from "@/integrations/supabase/client";

import { MIN_PASSWORD, OWN_PASSWORD_MARK, ownPasswordProblem } from "./auth-rules";

const EYE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

const BODY = `<h1>Set your own password</h1>
<p class="sub">You signed in with the password you were given. Choose one only you know.</p>
<form class="af" novalidate>
  <div><div class="afl"><label for="fpNew">New password</label></div>
    <div class="pw"><input class="ain" id="fpNew" type="password" autocomplete="new-password" placeholder="At least ${MIN_PASSWORD} characters"><button type="button" class="eye" data-eye aria-label="Show password">${EYE}</button></div></div>
  <p data-msg role="alert" hidden style="margin:0;font-size:13px;color:var(--eh-danger-ink)"></p>
  <button class="abtn p" type="submit">Save</button>
</form>
<p class="foot"><button type="button" data-skip style="border:0;padding:0;background:none;font:inherit;color:inherit;text-decoration:underline;cursor:pointer">Keep this one for now</button></p>`;

function failure(error: { message: string; code?: string | undefined }): string {
  const text = `${error.code ?? ""} ${error.message}`;
  if (/same.?password|different from the old/i.test(text))
    return "Choose a password different from the one you signed in with.";
  if (/weak|pwned|breach/i.test(text))
    return "That password is too easy to guess or has appeared in a data breach. Choose another.";
  return "That didn’t go through. Try again, or keep this one for now.";
}

/**
 * Draws the screen and settles once the person has saved a password of their own or chosen
 * to keep the given one. Either way the account's mark is cleared, so it is not asked again.
 */
export function askOwnPassword(current: string): Promise<void> {
  const frame = document.querySelector<HTMLElement>("#authgate .auth-f");
  // Nothing to draw on: the sign-in goes on as before.
  if (!frame) return Promise.resolve();
  for (const child of [...frame.children]) if (!child.classList.contains("lgo")) child.remove();
  frame.insertAdjacentHTML("beforeend", BODY);
  const one = <T extends Element>(selector: string): T => {
    const found = frame.querySelector<T>(selector);
    if (!found) throw new Error(`Set your own password: ${selector} missing`);
    return found;
  };
  const form = one<HTMLFormElement>("form");
  const next = one<HTMLInputElement>("#fpNew");
  const eye = one<HTMLButtonElement>("[data-eye]");
  const message = one<HTMLElement>("[data-msg]");
  const save = one<HTMLButtonElement>('button[type="submit"]');
  const skip = one<HTMLButtonElement>("[data-skip]");
  let working = false;

  const say = (text: string): void => {
    message.textContent = text;
    message.hidden = !text;
  };
  const busy = (on: boolean): void => {
    working = on;
    save.disabled = on;
    skip.disabled = on;
    save.textContent = on ? "Saving" : "Save";
  };
  eye.addEventListener("click", () => {
    const show = next.type === "password";
    next.type = show ? "text" : "password";
    eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
  // Keys stay in the form: the prototype's own shortcuts must not fire behind it.
  frame.addEventListener("keydown", (event) => event.stopPropagation());

  return new Promise((resolve) => {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (working) return;
      const problem = ownPasswordProblem(current, next.value);
      if (problem) {
        say(problem);
        return;
      }
      busy(true);
      say("");
      void supabase.auth
        .updateUser({
          password: next.value,
          current_password: current,
          data: { [OWN_PASSWORD_MARK]: false },
        })
        .then(({ error }) => {
          if (error) {
            busy(false);
            say(failure(error));
            return;
          }
          resolve();
        })
        .catch((error: unknown) => {
          console.error(error);
          busy(false);
          say("That didn’t go through. Try again, or keep this one for now.");
        });
    });
    skip.addEventListener("click", () => {
      if (working) return;
      busy(true);
      save.textContent = "Save";
      // If the mark cannot be cleared the person is simply asked again next time.
      void supabase.auth
        .updateUser({ data: { [OWN_PASSWORD_MARK]: false } })
        .then(({ error }) => {
          if (error) console.error(error.message);
        })
        .catch((error: unknown) => console.error(error))
        .finally(resolve);
    });
    next.focus();
  });
}
