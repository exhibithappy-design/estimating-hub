// Screenshots on feedback notes. The prototype's feedback form (fbAdd, fbSubmit, fbPaint in
// hub-app.js) asks this for the rules, the upload and the pictures; they live in the private
// `feedback-shots` bucket, where only the sender and admins can open them.
import { supabase } from "@/integrations/supabase/client";
import { shotPath, shotProblem } from "./feedback-shots-rules";

const BUCKET = "feedback-shots";

interface Shots {
  problem: (file: File, have: number) => string;
  put: (noteId: string, files: File[]) => Promise<string[]>;
  url: (path: string) => Promise<string | null>;
}

export function installFeedbackShots(): void {
  const shots: Shots = {
    problem: (file, have) => shotProblem(file, have),
    // All or nothing: a note is sent only with every picture it shows.
    put: async (noteId, files) => {
      const { data } = await supabase.auth.getSession();
      const userId = data.session?.user.id;
      if (!userId) throw new Error("Not signed in");
      const done: string[] = [];
      try {
        for (const [index, file] of files.entries()) {
          const problem = shotProblem(file, index);
          if (problem) throw new Error(problem);
          const path = shotPath(userId, noteId, index, file.type);
          const { error } = await supabase.storage
            .from(BUCKET)
            .upload(path, file, { contentType: file.type, cacheControl: "3600" });
          if (error) throw error;
          done.push(path);
        }
      } catch (error) {
        if (done.length) await supabase.storage.from(BUCKET).remove(done);
        throw error;
      }
      return done;
    },
    // Fetched as the signed-in person and kept as a link only this page can open.
    url: async (path) => {
      const { data, error } = await supabase.storage.from(BUCKET).download(path);
      if (error || !data) return null;
      return URL.createObjectURL(data);
    },
  };
  Object.assign(window, { EH_fbShots: shots });
}
