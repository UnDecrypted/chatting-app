import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

export interface AppProfile {
  id: string;
  auth_user_id: string;
  email: string;
  name: string;
  data: Record<string, unknown>;
}

function getPublicSupabaseConfig() {
  const url =
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      "Supabase is not configured. Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_PUBLISHABLE_KEY (or a supported NEXT_PUBLIC key)."
    );
  }

  return { url, publishableKey };
}

function getSupabaseAdminConfig() {
  const { url } = getPublicSupabaseConfig();
  const serviceRoleKey =
    process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error(
      "Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY for server-side database access."
    );
  }
  return { url, serviceRoleKey };
}

export function getSupabaseProjectUrl() {
  return getPublicSupabaseConfig().url;
}

export async function createSupabaseServerClient() {
  const { url, publishableKey } = getPublicSupabaseConfig();
  const cookieStore = await cookies();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options);
        });
      },
    },
  });
}

export function createSupabaseAdminClient(): SupabaseClient {
  const { url, serviceRoleKey } = getSupabaseAdminConfig();
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getCurrentProfile(): Promise<AppProfile | null> {
  const supabase = await createSupabaseServerClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) return null;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("id, auth_user_id, email, name, data")
    .eq("auth_user_id", authData.user.id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    ...data,
    data: {
      ...data.data,
      isVerified: Boolean(authData.user.email_confirmed_at),
    },
  } as AppProfile;
}

export function toSafeUser(profile: AppProfile) {
  return {
    ...profile.data,
    id: profile.id,
    name: profile.name,
    email: profile.email,
    isVerified: Boolean(profile.data.isVerified),
  };
}

interface ServerRoomContext {
  ownerId?: string;
  members?: string[];
  channels?: Array<{ id: string; allowedRoleIds?: string[] }>;
  roles?: Array<{
    id: string;
    permissions?: { sendMessages?: boolean; deleteMessages?: boolean };
  }>;
  memberRoles?: Record<string, string[]>;
  channel: {
    id: string;
    type?: "text" | "voice";
    allowedRoleIds?: string[];
  };
}

async function getServerRoomContext(
  profile: AppProfile,
  roomId: string
): Promise<ServerRoomContext | null> {
  const admin = createSupabaseAdminClient();
  const { data: servers, error } = await admin.from("servers").select("data");
  if (error) throw error;

  for (const row of servers ?? []) {
    const server = row.data as Omit<ServerRoomContext, "channel">;
    const channel = server.channels?.find((item) => item.id === roomId);
    if (!channel) continue;

    const isMember =
      server.members?.includes("*") ||
      server.members?.includes(profile.id) ||
      server.ownerId === profile.id;
    if (!isMember) continue;

    return { ...server, channel };
  }
  return null;
}

export async function canAccessRoom(profile: AppProfile, roomId: string) {
  if (roomId.startsWith("dm_")) {
    const participants = roomId.slice(3).split("_");
    return participants.length === 2 && participants.includes(profile.id);
  }

  const context = await getServerRoomContext(profile, roomId);
  if (!context) return false;
  const allowedRoleIds = context.channel.allowedRoleIds ?? [];
  if (allowedRoleIds.length === 0 || context.ownerId === profile.id) return true;
  const memberRoleIds = context.memberRoles?.[profile.id] ?? [];
  return allowedRoleIds.some((roleId) => memberRoleIds.includes(roleId));
}

export async function canSendMessages(profile: AppProfile, roomId: string) {
  if (roomId.startsWith("dm_")) return canAccessRoom(profile, roomId);
  const context = await getServerRoomContext(profile, roomId);
  if (!context) return false;
  if (context.channel.type === "voice") return false;
  if (context.ownerId === profile.id) return true;

  const memberRoleIds = context.memberRoles?.[profile.id] ?? [];
  if (memberRoleIds.length === 0) return true;
  return (context.roles ?? []).some(
    (role) =>
      memberRoleIds.includes(role.id) && role.permissions?.sendMessages === true
  );
}

export async function canModerateMessages(profile: AppProfile, roomId: string) {
  if (roomId.startsWith("dm_")) return false;
  const context = await getServerRoomContext(profile, roomId);
  if (!context) return false;
  if (context.ownerId === profile.id) return true;

  const memberRoleIds = context.memberRoles?.[profile.id] ?? [];
  return (context.roles ?? []).some(
    (role) =>
      memberRoleIds.includes(role.id) &&
      role.permissions?.deleteMessages === true
  );
}
