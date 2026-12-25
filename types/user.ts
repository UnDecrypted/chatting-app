export const USER_TEMPLATE = {
  id: "",
  name: "",
  email: "",
  role: "user" as "user" | "admin",
  bio: "",
  avatarColor: "bg-indigo-600",
  avatarUrl: "",
  bannerColor: "bg-zinc-800",
  bannerUrl: "",
  createdAt: "",
  lastLoginAt: null as string | null,
  loginCount: 0,
  isVerified: false,
};

export type User = typeof USER_TEMPLATE;