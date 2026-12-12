"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ChatMessageView, NoticeCode, StreamEvent, ViewPart } from "@/lib/mentor-view";
import { Notice, QuranCard, SayingCard, SessionCardView, SupportCard } from "@/components/content-cards";
import { SendIcon } from "@/components/icons";
import { newSessionAction } from "@/app/actions/chat";
import { ReportButton } from "./report-button";

type Props = { conversationId: string; nickname: string; initialMessages: ChatMessageView[]; initiallyClosed: boolean };

export function ChatClient({ conversationId, nickname, initialMessages, initiallyClosed }: Props) {
  const router = useRouter();
  const messages = initialMessages;
  const [live, setLive] = useState<ViewPart[] | null>(null);
  const [pendingUser, setPendingUser] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [closed, setClosed] = useState(initiallyClosed);
  const [error, setError] = useState<NoticeCode | null>(null);
  const [, startRefresh] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = live !== null;

  // Fresh server data (after router.refresh) replaces the live bubble with the saved messages.
  const [seenMessages, setSeenMessages] = useState(initialMessages);
  if (seenMessages !== initialMessages) {
    setSeenMessages(initialMessages);
    setLive(null);
    setPendingUser(null);
  }
  useEffect(() => {
    // Braces matter: newer browsers return a Promise from scrollIntoView, and
    // React would try to call a returned value as the effect's cleanup.
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, live, pendingUser]);

  async function send() {
    const body = text.trim();
    if (!body || busy || closed) return;
    setText("");
    setError(null);
    setPendingUser(body);
    setLive([]);
    let parts: ViewPart[] = [];
    let textOpen = false;
    const push = (next: ViewPart[]) => {
      parts = next;
      setLive([...next]);
    };

    try {
      const res = await fetch(`/api/chat/${conversationId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: body }),
      });
      if (!res.ok || !res.body) throw new Error(String(res.status));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.type === "text") {
            const last = parts.at(-1);
            if (textOpen && last?.type === "text") push([...parts.slice(0, -1), { type: "text", text: last.text + ev.delta }]);
            else push([...parts, { type: "text", text: ev.delta }]);
            textOpen = true;
          } else if (ev.type === "reset") {
            if (textOpen && parts.at(-1)?.type === "text") push(parts.slice(0, -1));
            textOpen = false;
          } else if (ev.type === "part") {
            push([...parts, ev.part]);
            textOpen = false;
          } else if (ev.type === "done") {
            if (ev.closed) setClosed(true);
          } else if (ev.type === "error") {
            setError(ev.code);
          }
        }
      }
    } catch {
      setError("error");
    } finally {
      // Reload saved messages (with ids for reporting); the effect above then drops the live bubble.
      startRefresh(() => router.refresh());
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-11rem)] flex-col">
      <div className="flex-1 space-y-4" aria-live="polite">
        {messages.length === 0 && !pendingUser && (
          <div className="card text-center">
            <p className="font-reading text-lg">أهلًا يا {nickname}.</p>
            <p className="mt-1 text-muted">ابدأ بنية الجلسة، أو احكي اللي شاغلك النهارده.</p>
          </div>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} />
        ))}
        {pendingUser && (
          <Bubble message={{ id: "pending", role: "user", parts: [{ type: "text", text: pendingUser }], createdAt: "" }} />
        )}
        {live && (
          <Bubble
            message={{ id: "live", role: "assistant", parts: live, createdAt: "" }}
            typing={live.length === 0 || live.at(-1)?.type !== "text"}
          />
        )}
        {error && <Notice code={error} />}
        <div ref={bottomRef} />
      </div>

      {closed ? (
        <div className="sticky bottom-24 mt-6 rounded-2xl border border-line bg-surface p-4 text-center">
          <p className="text-muted">الجلسة اتختمت. بطاقتها محفوظة في البطاقات.</p>
          <div className="mt-3 flex justify-center gap-2">
            <Link href="/cards" className="btn-secondary">
              البطاقات
            </Link>
            <form action={newSessionAction}>
              <button className="btn-primary">جلسة جديدة</button>
            </form>
          </div>
        </div>
      ) : (
        <form
          className="sticky bottom-24 mt-6 flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label htmlFor="message" className="sr-only">
            رسالتك
          </label>
          <textarea
            id="message"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={4000}
            placeholder="اكتب هنا…"
            className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 focus:outline-none field-sizing-content"
          />
          <button type="submit" aria-label="إرسال" disabled={busy || !text.trim()} className="btn-primary h-11 w-11 shrink-0 p-0">
            <SendIcon className="h-5 w-5 -scale-x-100" />
          </button>
        </form>
      )}
    </div>
  );
}

function Bubble({ message, typing = false }: { message: ChatMessageView; typing?: boolean }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-start">
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-ss-md bg-accent px-4 py-2.5 text-white">
          {message.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text}</span> : null))}
        </div>
      </div>
    );
  }
  const persisted = message.id !== "live";
  const hasText = message.parts.some((p) => p.type === "text");
  return (
    <div className="space-y-3">
      {message.parts.map((p, i) => (
        <Part key={i} part={p} />
      ))}
      {typing && (
        <div className="flex gap-1 px-2 py-1" aria-label="بيكتب">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-2 w-2 animate-pulse rounded-full bg-muted/50" style={{ animationDelay: `${i * 150}ms` }} />
          ))}
        </div>
      )}
      {persisted && hasText && <ReportButton messageId={message.id} />}
    </div>
  );
}

function Part({ part }: { part: ViewPart }) {
  switch (part.type) {
    case "text":
      return <p className="max-w-[92%] whitespace-pre-wrap font-reading text-[1.05rem] leading-loose">{part.text}</p>;
    case "saying":
      return <SayingCard saying={part.saying} />;
    case "quran":
      return <QuranCard quote={part.quote} />;
    case "support":
      return <SupportCard kind={part.kind} />;
    case "card":
      return (
        <SessionCardView
          card={part.card}
          footer={
            part.commitmentIds.length > 0 && (
              <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                {part.commitmentIds.map((cid, i) => (
                  <Link key={cid} href={`/reminders?commitment=${cid}`} className="btn-secondary px-4 py-1.5 text-sm">
                    تذكير: {part.card.nextSteps[i]?.text}
                  </Link>
                ))}
              </div>
            )
          }
        />
      );
    case "notice":
      return <Notice code={part.code} />;
  }
}
