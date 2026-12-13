// "New here? Take the tour.": a small card beside the play button in the sidebar, shown once
// per person after their first sign-in. The account is marked the moment the card is on
// screen, so it never comes back, whatever the person does with it.
import { supabase } from "@/integrations/supabase/client";

import { TOUR_OFFERED_MARK, tourOfferDue } from "./auth-rules";

const CARD = `<p class="tct">New here? Take the tour.</p>
<div class="tca"><button type="button" class="btn sm primary" data-start>Start tour</button><button type="button" class="btn sm" data-later>Later</button></div>`;

function place(card: HTMLElement, button: Element): void {
  const at = button.getBoundingClientRect();
  const width = card.offsetWidth;
  const left = Math.max(12, Math.min(at.left + at.width / 2 - 28, window.innerWidth - width - 12));
  card.style.left = `${Math.round(left)}px`;
  card.style.bottom = `${Math.round(window.innerHeight - at.top + 10)}px`;
  card.style.setProperty("--tc-arrow", `${Math.round(at.left + at.width / 2 - left)}px`);
}

export async function offerTourOnce(): Promise<void> {
  // Asked of the account itself, not this browser's copy: the card is once per person.
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user || !tourOfferDue(user.user_metadata)) return;
  const button = document.querySelector("#side .side-bell.tourb");
  // No sidebar on screen (the sign-in screen, or a page that did not load): asked next time.
  if (!button || document.getElementById("authgate")) return;
  const card = document.createElement("div");
  card.className = "tourcard";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", "Take the tour");
  card.innerHTML = CARD;
  document.body.appendChild(card);
  // The sidebar is drawn again on every change, so the play button is looked up each time.
  const again = (): void => {
    const now = document.querySelector("#side .side-bell.tourb");
    if (now) place(card, now);
  };
  again();
  window.addEventListener("resize", again);
  const close = (): void => {
    window.removeEventListener("resize", again);
    card.remove();
  };
  card.querySelector("[data-later]")?.addEventListener("click", close);
  card.querySelector("[data-start]")?.addEventListener("click", () => {
    close();
    (window as unknown as { tourPick: () => void }).tourPick();
  });
  const { error } = await supabase.auth.updateUser({ data: { [TOUR_OFFERED_MARK]: true } });
  // If the mark could not be saved the card is simply offered again at the next visit.
  if (error) console.error(error.message);
}
