/* eslint-disable @typescript-eslint/no-explicit-any -- the scaffolded template shape */
import type { ComponentType } from "react";

import { template as confirmed } from "./client-confirmed";
import { template as approval } from "./needs-approval";
import { template as expiring } from "./room-expiring";
import { template as published } from "./room-published";
import { template as assigned } from "./show-assigned";

export interface TemplateEntry {
  component: ComponentType<any>;
  subject: string | ((data: Record<string, any>) => string);
  displayName?: string;
  previewData?: Record<string, any>;
  /** Fixed recipient — overrides caller-provided recipientEmail when set. */
  to?: string;
}

// The app's five internal emails. Each is sent by its own server code in
// src/lib/app-emails.server.ts, never from the browser.
export const TEMPLATES: Record<string, TemplateEntry> = {
  "show-assigned": assigned,
  "needs-approval": approval,
  "room-published": published,
  "client-confirmed": confirmed,
  "room-expiring": expiring,
};
