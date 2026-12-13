// Screenshots on a feedback note (Alex, Dec 13 2026): up to 5 images per note, 5 MB each.

export const SHOTS_PER_NOTE = 5;
export const SHOT_MAX_BYTES = 5 * 1024 * 1024;
export const SHOT_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** Why this file cannot be added to a note that already has `have` images; "" when it can. */
export function shotProblem(
  file: { type: string; size: number; name?: string },
  have: number,
): string {
  if (!SHOT_TYPES[file.type]) return "Only PNG, JPG, GIF or WebP images can be attached.";
  if (file.size > SHOT_MAX_BYTES) return `${file.name || "That image"} is over 5 MB.`;
  if (have >= SHOTS_PER_NOTE) return `A note takes up to ${SHOTS_PER_NOTE} images.`;
  return "";
}

/** Where one image of a note is kept: in its sender's own folder, which the storage rules check. */
export function shotPath(userId: string, noteId: string, index: number, type: string): string {
  return `${userId}/${noteId}/${index + 1}.${SHOT_TYPES[type] ?? "png"}`;
}
