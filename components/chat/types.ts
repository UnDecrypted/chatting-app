import { User } from "@/types/user";

export type SafeUser = User & {
  lastMessageAt?: string | null;
  lastMessage?: string;
};