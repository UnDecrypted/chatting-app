"use client";

import { useEffect, useRef, useState } from "react";
import {
  CloseLinear,
  FileTextLinear,
  ForwardLinear,
  HamburgerMenuLinear,
  HashtagLinear,
  LockKeyholeLinear,
  MenuDotsLinear,
  PaperclipLinear,
  PhoneCallingLinear,
  ReplyLinear,
  UserLinear,
  VideocameraLinear,
  VolumeLoudLinear,
} from "@icons-d2/react";
import type {
  ChatMessage as BaseChatMessage,
  MessageAttachment,
} from "@/app/api/messages/route";
import type { ServerChannel } from "@/app/api/servers/settings/route";
import type { SafeUser } from "./types";

export interface ReplyPreview {
  id: string;
  sender: string;
  text: string;
}

export type ExtendedChatMessage = BaseChatMessage & {
  replyTo?: ReplyPreview | null;
  forwardedFrom?: string | null;
  attachment?: MessageAttachment | null;
};

interface ChatMainAreaProps {
  isDmMode: boolean;
  currentDmUser: SafeUser | null;
  currentChannel: ServerChannel | null;
  isVoiceChannel?: boolean;
  activeRoomId: string | null;
  messages: ExtendedChatMessage[];
  messageInput: string;
  sending: boolean;
  uploadingFile?: boolean;
  pendingAttachment?: MessageAttachment | null;
  actionError?: string | null;
  onSelectFile?: (file: File) => void;
  onClearAttachment?: () => void;
  users: SafeUser[];
  currentUserId?: string;
  canDeleteMessages?: boolean;
  canSendMessages?: boolean;
  isProfilePopoutOpen?: boolean;
  isAnyPopoutActive?: boolean;
  replyingTo?: ExtendedChatMessage | null;
  onCancelReply?: () => void;
  onOpenMobileMenu: () => void;
  onMessageInputChange: (val: string) => void;
  onSendMessage: (e: React.FormEvent) => void;
  onSelectUserProfile: (target: SafeUser, rect: DOMRect) => void;
  onReplyMessage?: (msg: ExtendedChatMessage) => void;
  onForwardMessage?: (msg: ExtendedChatMessage) => void;
  onDeleteMessage?: (msgId: string) => void;
  onStartVoiceCall?: () => void;
  onStartVideoCall?: () => void;
  isCalling?: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ChatMainArea({
  isDmMode,
  currentDmUser,
  currentChannel,
  isVoiceChannel = false,
  activeRoomId,
  messages,
  messageInput,
  sending,
  uploadingFile = false,
  pendingAttachment = null,
  actionError = null,
  onSelectFile,
  onClearAttachment,
  users,
  currentUserId,
  canDeleteMessages = false,
  canSendMessages = true,
  isProfilePopoutOpen = false,
  isAnyPopoutActive = false,
  replyingTo = null,
  onCancelReply,
  onOpenMobileMenu,
  onMessageInputChange,
  onSendMessage,
  onSelectUserProfile,
  onReplyMessage,
  onForwardMessage,
  onDeleteMessage,
  onStartVoiceCall,
  onStartVideoCall,
  isCalling = false,
}: ChatMainAreaProps) {
  const [openMoreId, setOpenMoreId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lockHoverActions = isAnyPopoutActive || Boolean(openMoreId);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeRoomId]);

  useEffect(() => {
    if (replyingTo) {
      inputRef.current?.focus();
    }
  }, [replyingTo]);

  useEffect(() => {
    if (!openMoreId) return;
    const closeMenu = () => setOpenMoreId(null);
    window.addEventListener("click", closeMenu);
    return () => window.removeEventListener("click", closeMenu);
  }, [openMoreId]);

  const findUserForMessage = (
    msg: ExtendedChatMessage
  ): SafeUser | undefined => {
    if (msg.senderId) {
      const byId = users.find((u) => u.id === msg.senderId);
      if (byId) return byId;
    }
    return users.find(
      (u) => u.name.toLowerCase() === msg.sender.toLowerCase()
    );
  };

  const handleCopyText = (msg: ExtendedChatMessage) => {
    const content = msg.text || msg.attachment?.url || "";
    navigator.clipboard.writeText(content);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1500);
    setOpenMoreId(null);
  };

  const headerTitle = isDmMode
    ? currentDmUser?.name ?? "Direct Messages"
    : currentChannel
      ? currentChannel.name
      : "Channel";

  return (
    <main className="flex min-w-0 flex-1 flex-col bg-zinc-900">
      {/* Header Chat */}
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-zinc-800/80 bg-zinc-900 px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Buka menu"
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white md:hidden"
          >
            <HamburgerMenuLinear size={18} />
          </button>

          {isDmMode ? (
            <UserLinear size={17} className="text-zinc-400" />
          ) : (
            currentChannel?.type === "voice" ? (
              <VolumeLoudLinear size={18} className="text-zinc-400" />
            ) : currentChannel?.allowedRoleIds?.length ? (
              <LockKeyholeLinear size={18} className="text-zinc-400" />
            ) : (
              <HashtagLinear size={18} className="text-zinc-400" />
            )
          )}

          <h1 className="truncate text-sm font-bold text-white">
            {headerTitle}
          </h1>
        </div>

        {activeRoomId && (
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={isCalling || !onStartVoiceCall}
              onClick={onStartVoiceCall}
              title={isVoiceChannel ? "Join Voice Channel" : "Join Voice Room"}
              aria-label={isVoiceChannel ? "Join Voice Channel" : "Join Voice Room"}
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <PhoneCallingLinear size={16} />
              <span className="hidden sm:inline">
                {isVoiceChannel ? "Join Voice" : "Voice"}
              </span>
            </button>

            {!isVoiceChannel && <button
              type="button"
              disabled={isCalling || !onStartVideoCall}
              onClick={onStartVideoCall}
              title="Join Video Room"
              aria-label="Join Video Room"
              className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <VideocameraLinear size={16} />
              <span className="hidden sm:inline">Video</span>
            </button>}
          </div>
        )}
      </header>

      {actionError && (
        <p
          role="alert"
          className="border-b border-red-900/60 bg-red-950/40 px-4 py-2 text-xs text-red-300"
        >
          {actionError}
        </p>
      )}

      {/* Daftar Pesan */}
      <div className="flex-1 space-y-1 overflow-y-auto px-4 py-4">
        {isVoiceChannel ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <VolumeLoudLinear size={48} className="text-indigo-300" />
            <h2 className="text-lg font-semibold text-white">
              {currentChannel?.name}
            </h2>
            <p className="max-w-sm text-sm text-zinc-400">
              {isCalling
                ? "Kamu sudah terhubung. Kontrol mikrofon dan peserta ada di panel voice."
                : "Pilih channel ini untuk bergabung dan mulai bicara."}
            </p>
            {!isCalling && (
              <button
                type="button"
                onClick={onStartVoiceCall}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                Gabung Voice
              </button>
            )}
          </div>
        ) : !activeRoomId ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Pilih percakapan atau channel terlebih dahulu.
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-zinc-500">
            Belum ada pesan. Mulai obrolan sekarang!
          </div>
        ) : (
          messages.map((msg) => {
            const matchedUser = findUserForMessage(msg);
            const initials = msg.sender
              .trim()
              .split(/\s+/)
              .map((w) => w[0])
              .join("")
              .toUpperCase()
              .slice(0, 2);

            const isOwnMsg = Boolean(
              currentUserId && msg.senderId === currentUserId
            );
            const allowDelete = Boolean(
              onDeleteMessage && (isOwnMsg || canDeleteMessages)
            );
            const isMoreOpen = openMoreId === msg.id;
            const showMoreMenu = isMoreOpen && !isAnyPopoutActive;

            return (
              <div
                key={msg.id}
                className={`group relative flex items-start gap-3 rounded-lg px-2.5 py-2 transition ${
                  lockHoverActions ? "" : "hover:bg-zinc-800/45"
                }`}
              >
                {/* Avatar */}
                <button
                  type="button"
                  disabled={isProfilePopoutOpen}
                  onClick={(e) => {
                    if (!matchedUser || isProfilePopoutOpen) return;
                    onSelectUserProfile(
                      matchedUser,
                      e.currentTarget.getBoundingClientRect()
                    );
                  }}
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-xs font-bold uppercase text-white disabled:cursor-default ${
                    matchedUser?.avatarColor || "bg-indigo-600"
                  }`}
                >
                  {matchedUser?.avatarUrl ? (
                    <img
                      src={matchedUser.avatarUrl}
                      alt={msg.sender}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </button>

                {/* Isi Pesan */}
                <div className="min-w-0 flex-1">
                  {msg.forwardedFrom && (
                    <p className="mb-0.5 text-[10px] font-medium italic text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <ForwardLinear size={13} />
                        Forwarded from {msg.forwardedFrom}
                      </span>
                    </p>
                  )}

                  {msg.replyTo && (
                    <div className="mb-1 flex items-center gap-1.5 rounded-md border-l-2 border-indigo-500 bg-zinc-950/70 px-2 py-1 text-[11px] text-zinc-400">
                      <span className="font-semibold text-indigo-300">
                        @{msg.replyTo.sender}
                      </span>
                      <span className="truncate">{msg.replyTo.text}</span>
                    </div>
                  )}

                  <div className="flex items-baseline gap-2">
                    <button
                      type="button"
                      disabled={isProfilePopoutOpen}
                      onClick={(e) => {
                        if (!matchedUser || isProfilePopoutOpen) return;
                        onSelectUserProfile(
                          matchedUser,
                          e.currentTarget.getBoundingClientRect()
                        );
                      }}
                      className="text-sm font-semibold text-white hover:underline disabled:cursor-default disabled:hover:no-underline"
                    >
                      {msg.sender}
                    </button>
                    <span className="text-[11px] text-zinc-500">
                      {msg.time}
                    </span>
                  </div>

                  {msg.text && (
                    <p className="mt-0.5 break-words text-sm text-zinc-200">
                      {msg.text}
                    </p>
                  )}

                  {msg.attachment && (
                    <div className="mt-1.5">
                      {msg.attachment.mimeType.startsWith("image/") ? (
                        <a
                          href={msg.attachment.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block max-w-xs overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
                        >
                          <img
                            src={msg.attachment.url}
                            alt={msg.attachment.name}
                            className="max-h-64 w-full object-cover"
                          />
                        </a>
                      ) : (
                        <a
                          href={msg.attachment.url}
                          download={msg.attachment.name}
                          className="inline-flex max-w-xs items-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-900"
                        >
                          <PaperclipLinear size={18} className="shrink-0" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-white">
                              {msg.attachment.name}
                            </p>
                            <p className="text-[10px] text-zinc-400">
                              {formatFileSize(msg.attachment.size)} • Unduh
                            </p>
                          </div>
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Action Bar pojok kanan atas saat hover (mati bila ada popout/menu aktif) */}
                <div
                  className={`absolute -top-2.5 right-3 z-20 flex items-center gap-0.5 rounded-lg border border-zinc-700/90 bg-zinc-950/95 p-0.5 shadow-lg transition ${
                    showMoreMenu
                      ? "opacity-100"
                      : lockHoverActions
                        ? "pointer-events-none opacity-0"
                        : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onReplyMessage?.(msg)}
                    title="Reply"
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                  >
                    <ReplyLinear size={15} />
                    <span>Reply</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onForwardMessage?.(msg)}
                    title="Forward"
                    className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                  >
                    <ForwardLinear size={15} />
                    <span>Forward</span>
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMoreId(isMoreOpen ? null : msg.id);
                      }}
                      title="More"
                      aria-label="More options"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-xs font-bold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                    >
                      <MenuDotsLinear size={16} />
                    </button>

                    {showMoreMenu && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute top-7 right-0 z-30 w-36 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
                      >
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg)}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left text-xs text-zinc-200 hover:bg-zinc-800"
                        >
                          <span>
                            {copiedId === msg.id ? "Tersalin!" : "Salin Pesan"}
                          </span>
                        </button>

                        {allowDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMoreId(null);
                              onDeleteMessage?.(msg.id);
                            }}
                            className="flex w-full items-center px-3 py-1.5 text-left text-xs text-red-400 hover:bg-red-950/60 hover:text-red-300"
                          >
                            Hapus Pesan
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Form Kirim Pesan + Banner Reply & Lampiran */}
      {!isVoiceChannel && <form
        onSubmit={onSendMessage}
        className="shrink-0 border-t border-zinc-800/80 bg-zinc-900 px-4 py-3"
      >
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && onSelectFile) {
              onSelectFile(file);
            }
            e.target.value = "";
          }}
        />

        {pendingAttachment && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2.5">
              {pendingAttachment.mimeType.startsWith("image/") ? (
                <img
                  src={pendingAttachment.url}
                  alt={pendingAttachment.name}
                  className="h-10 w-10 shrink-0 rounded-lg object-cover"
                />
              ) : (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-sm">
                  <FileTextLinear size={20} className="text-zinc-300" />
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-medium text-zinc-100">
                  {pendingAttachment.name}
                </p>
                <p className="text-[10px] text-zinc-400">
                  {formatFileSize(pendingAttachment.size)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearAttachment}
              aria-label="Hapus lampiran"
              className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <CloseLinear size={15} />
            </button>
          </div>
        )}

        {replyingTo && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-t-xl border border-b-0 border-zinc-800 bg-zinc-950/90 px-3 py-1.5 text-xs">
            <div className="min-w-0 truncate text-zinc-400">
              <span>Replying to </span>
              <span className="font-semibold text-indigo-400">
                @{replyingTo.sender}
              </span>
              <span className="ml-1.5 text-zinc-300">{replyingTo.text}</span>
            </div>
            <button
              type="button"
              onClick={onCancelReply}
              aria-label="Batalkan reply"
              className="shrink-0 rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <CloseLinear size={15} />
            </button>
          </div>
        )}

        <div
          className={`flex items-center gap-2 border border-zinc-800 bg-zinc-950 px-3 py-2 ${
            replyingTo ? "rounded-b-xl" : "rounded-xl"
          }`}
        >
          <button
            type="button"
            disabled={!activeRoomId || !canSendMessages || sending || uploadingFile}
            onClick={() => fileInputRef.current?.click()}
            title="Lampirkan file"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm text-zinc-400 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40"
          >
            {uploadingFile ? "..." : <PaperclipLinear size={17} />}
          </button>

          <input
            ref={inputRef}
            type="text"
            value={messageInput}
            onChange={(e) => onMessageInputChange(e.target.value)}
            disabled={!activeRoomId || !canSendMessages || sending}
            placeholder={
              !canSendMessages
                ? "Role kamu tidak memiliki izin mengirim pesan"
                : activeRoomId
                ? `Kirim pesan ke ${isDmMode ? `@${headerTitle}` : `#${headerTitle}`}`
                : "Pilih room dulu..."
            }
            className="w-full bg-transparent text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={
              !activeRoomId ||
              !canSendMessages ||
              (!messageInput.trim() && !pendingAttachment) ||
              sending ||
              uploadingFile
            }
            className="shrink-0 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {sending ? "..." : "Kirim"}
          </button>
        </div>
      </form>}
    </main>
  );
}