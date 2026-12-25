import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import path from "node:path";

const projectUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey =
  process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

if (!projectUrl || !serviceRoleKey || !siteUrl) {
  throw new Error(
    "Set SUPABASE_URL, SUPABASE_SECRET_KEY, and NEXT_PUBLIC_SITE_URL in .env.local first."
  );
}
if (!process.argv.includes("--confirm-invites")) {
  throw new Error(
    "This import sends account-invitation emails. Re-run with --confirm-invites to confirm."
  );
}

const supabase = createClient(projectUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const root = process.cwd();

async function readJson(relativePath, fallback) {
  try {
    return JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    throw error;
  }
}

function collectLegacyUploads(value, result = new Set()) {
  if (typeof value === "string") {
    const match = /^\/uploads\/([A-Za-z0-9._-]+)$/.exec(value);
    if (match) result.add(match[1]);
  } else if (Array.isArray(value)) {
    for (const item of value) collectLegacyUploads(item, result);
  } else if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectLegacyUploads(item, result);
  }
  return result;
}

const users = await readJson("data/users.json", []);
const servers = await readJson("data/servers.json", []);
const messagesByRoom = await readJson("data/messages.json", {});
const uploadNames = collectLegacyUploads([users, servers, messagesByRoom]);
const uploadUrls = new Map();

for (const name of uploadNames) {
  const filePath = path.join(root, "public", "uploads", name);
  const contents = await readFile(filePath);
  const { error } = await supabase.storage
    .from("chat-uploads")
    .upload(`legacy/${name}`, contents, { upsert: true });
  if (error) throw error;
  uploadUrls.set(
    `/uploads/${name}`,
    supabase.storage.from("chat-uploads").getPublicUrl(`legacy/${name}`).data.publicUrl
  );
}

function replaceUploadUrls(value) {
  if (typeof value === "string") return uploadUrls.get(value) ?? value;
  if (Array.isArray(value)) return value.map(replaceUploadUrls);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaceUploadUrls(item)])
    );
  }
  return value;
}

async function listAuthUsersByEmail() {
  const byEmail = new Map();
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 500,
    });
    if (error) throw error;
    for (const user of data.users) byEmail.set(user.email?.toLowerCase(), user);
    if (data.users.length < 500) break;
  }
  return byEmail;
}

const authUsersByEmail = await listAuthUsersByEmail();
for (const legacyUser of users) {
  const email = String(legacyUser.email ?? "").trim().toLowerCase();
  if (!legacyUser.id || !email) {
    throw new Error("A legacy user is missing its ID or email; no user records were imported.");
  }

  const profileData = { ...legacyUser };
  delete profileData.password;
  profileData.isVerified = false;
  const safeProfileData = replaceUploadUrls(profileData);
  let authUser = authUsersByEmail.get(email);

  if (!authUser) {
    const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${siteUrl.replace(/\/$/, "")}/auth/callback?invite=1`,
      data: {
        legacy_id: legacyUser.id,
        name: legacyUser.name ?? "",
        profile_data: safeProfileData,
      },
    });
    if (error) throw error;
    authUser = data.user;
    authUsersByEmail.set(email, authUser);
  }

  const { data: currentProfile, error: profileLookupError } = await supabase
    .from("profiles")
    .select("id")
    .eq("auth_user_id", authUser.id)
    .maybeSingle();
  if (profileLookupError) throw profileLookupError;

  if (currentProfile && currentProfile.id !== legacyUser.id) {
    const { error } = await supabase
      .from("profiles")
      .update({
        id: legacyUser.id,
        email,
        name: legacyUser.name ?? "",
        data: safeProfileData,
      })
      .eq("auth_user_id", authUser.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("profiles").upsert(
      {
        id: legacyUser.id,
        auth_user_id: authUser.id,
        email,
        name: legacyUser.name ?? "",
        data: safeProfileData,
      },
      { onConflict: "id" }
    );
    if (error) throw error;
  }
}

const transformedServers = replaceUploadUrls(servers);
if (transformedServers.length > 0) {
  const { error } = await supabase
    .from("servers")
    .upsert(transformedServers.map((server) => ({ id: server.id, data: server })));
  if (error) throw error;
}

const messageRows = Object.entries(messagesByRoom).flatMap(([roomId, roomMessages]) =>
  (Array.isArray(roomMessages) ? roomMessages : []).map((message) => {
    const createdAt = new Date(message.createdAt ?? Date.now());
    return {
      id: String(message.id ?? crypto.randomUUID()),
      room_id: roomId,
      sender_id: String(message.senderId ?? ""),
      data: replaceUploadUrls(message),
      created_at: Number.isNaN(createdAt.getTime())
        ? new Date().toISOString()
        : createdAt.toISOString(),
    };
  })
);

for (let offset = 0; offset < messageRows.length; offset += 500) {
  const { error } = await supabase
    .from("messages")
    .upsert(messageRows.slice(offset, offset + 500));
  if (error) throw error;
}

console.log(
  `Imported ${users.length} profiles, ${transformedServers.length} servers, ${messageRows.length} messages, and ${uploadNames.size} files. Account invitations were sent as needed.`
);
