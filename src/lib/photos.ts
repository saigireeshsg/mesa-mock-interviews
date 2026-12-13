import "server-only";
import { createServiceClient } from "@/lib/supabase/admin";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Uploads a profile photo to the public bucket and returns its URL. Null when no file was chosen. */
export async function uploadInterviewerPhoto(interviewerId: string, file: FormDataEntryValue | null): Promise<string | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = TYPES[file.type];
  if (!ext) throw new Error("Photo must be a JPG, PNG or WebP image.");
  if (file.size > 2 * 1024 * 1024) throw new Error("Photo must be under 2 MB.");
  const storage = createServiceClient().storage.from("interviewer-photos");
  const path = `${interviewerId}/${Date.now()}.${ext}`;
  const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error(`Photo upload failed: ${error.message}`);
  return storage.getPublicUrl(path).data.publicUrl;
}
