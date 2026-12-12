import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { isUuid } from "@/server/content/sayings";
import { loadConversationView } from "@/server/mentor/engine";
import { ChatClient } from "./chat-client";

export const metadata: Metadata = { title: "الجلسة" };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requireUser();
  const view = await loadConversationView(user.id, id);
  if (!view) notFound();
  return <ChatClient conversationId={id} nickname={user.nickname ?? ""} initialMessages={view.messages} initiallyClosed={view.status === "closed"} />;
}
