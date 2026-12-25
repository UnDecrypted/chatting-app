import {
  createSupabaseAdminClient,
  getSupabaseProjectUrl,
} from "@/lib/supabase";

const BUCKET = "chat-uploads";

function getStorageObjectPath(value: string) {
  try {
    const url = new URL(value);
    const projectUrl = getSupabaseProjectUrl();
    if (!projectUrl || url.origin !== new URL(projectUrl).origin) return null;

    const prefix = `/storage/v1/object/public/${BUCKET}/`;
    if (!url.pathname.startsWith(prefix)) return null;
    const objectPath = decodeURIComponent(url.pathname.slice(prefix.length));
    if (
      !objectPath ||
      objectPath.split("/").some((part) => !part || part === "." || part === "..")
    ) {
      return null;
    }
    return objectPath;
  } catch {
    return null;
  }
}

function containsObjectPath(value: unknown, objectPath: string): boolean {
  if (typeof value === "string") {
    return getStorageObjectPath(value) === objectPath;
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsObjectPath(item, objectPath));
  }
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((item) =>
      containsObjectPath(item, objectPath)
    );
  }
  return false;
}

export async function removeUploadIfUnused(url: string): Promise<boolean> {
  const objectPath = getStorageObjectPath(url);
  if (!objectPath) return false;

  const admin = createSupabaseAdminClient();
  const [profiles, servers, messages] = await Promise.all([
    admin.from("profiles").select("data"),
    admin.from("servers").select("data"),
    admin.from("messages").select("data"),
  ]);
  if (profiles.error) throw profiles.error;
  if (servers.error) throw servers.error;
  if (messages.error) throw messages.error;

  const referenced = [...(profiles.data ?? []), ...(servers.data ?? []), ...(messages.data ?? [])]
    .some((row) => containsObjectPath(row.data, objectPath));
  if (referenced) return false;

  const { error } = await admin.storage.from(BUCKET).remove([objectPath]);
  if (error) throw error;
  return true;
}
