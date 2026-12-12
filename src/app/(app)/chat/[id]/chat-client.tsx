"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ChatMessageView, NoticeCode, StreamEvent, ViewPart } from "@/lib/mentor-view";
import { MentorText, Notice, QuranCard, SayingCard, SessionCardView, SupportCard } from "@/components/content-cards";
import { SendIcon } from "@/components/icons";
import { newSessionAction } from "@/app/actions/chat";
import { setLanguageAction } from "@/app/actions/account";
import { ProposalChip } from "./proposal-chip";
import { ReportButton } from "./report-button";

type Props = {
  conversationId: string;
  language: "ar" | "en";
  initialMessages: ChatMessageView[];
  initiallyClosed: boolean;
};

type Request = { text: string } | { start: true } | { control: "end" | "other" };
const CONTROL_TEXT = { end: "أريد أن ننهي الجلسة ونلخّصها.", other: "اسألني شيئًا آخر." } as const;

export function ChatClient({ conversationId, language, initialMessages, initiallyClosed }: Props) {
  const router = useRouter();
  const messages = initialMessages;
  const [live, setLive] = useState<ViewPart[] | null>(null);
  const [pendingUser, setPendingUser] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<NoticeCode | null>(null);
  const [, startRefresh] = useTransition();
  const [switching, startSwitch] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);
  const started = useRef(false);
  const closed = initiallyClosed;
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

  // The mentor writes the opening, so an empty session asks for it once.
  useEffect(() => {
    if (started.current || closed || initialMessages.length > 0) return;
    started.current = true;
    void post({ start: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function post(body: Request) {
    setError(null);
    setPendingUser("text" in body ? body.text : "control" in body ? CONTROL_TEXT[body.control] : null);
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
        body: JSON.stringify(body),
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
          } else if (ev.type === "error") {
            setError(ev.code);
          }
        }
      }
    } catch {
      setError("error");
    } finally {
      // Reload saved messages (with ids for reporting); the check above then drops the live bubble.
      startRefresh(() => router.refresh());
    }
  }

  function send() {
    const body = text.trim();
    if (!body || busy || closed) return;
    setText("");
    void post({ text: body });
  }

  function toggleLanguage() {
    startSwitch(async () => {
      await setLanguageAction(language === "ar" ? "en" : "ar");
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-[calc(100dvh-11rem)] flex-col">
      <div className="flex-1 space-y-4" aria-live="polite">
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
          <p className="text-muted">هذه جلسة سابقة. خلاصتها محفوظة في صفحة الخلاصات.</p>
          <div className="mt-3 flex justify-center gap-2">
            <Link href="/cards" className="btn-secondary">
              الخلاصات
            </Link>
            <form action={newSessionAction}>
              <button className="btn-primary">جلسة جديدة</button>
            </form>
          </div>
        </div>
      ) : (
        <div className="sticky bottom-[calc(4.2rem+env(safe-area-inset-bottom))] z-10 -mx-4 mt-6 space-y-2 border-t border-line/70 bg-paper/95 px-4 pb-3 pt-3 backdrop-blur sm:-mx-6 sm:px-6">
          <nav aria-label="أدوات الجلسة" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 text-sm whitespace-nowrap [scrollbar-width:none]">
            <button type="button" className="chip" disabled={busy} onClick={() => void post({ control: "end" })}>
              أنهِ الجلسة ولخّصها
            </button>
            <button type="button" className="chip" disabled={busy} onClick={() => void post({ control: "other" })}>
              اسألني شيئًا آخر
            </button>
            <Link href="/home" className="chip">
              توقّف مؤقتًا
            </Link>
            <button
              type="button"
              className="chip"
              disabled={busy || switching}
              onClick={toggleLanguage}
              aria-label={language === "ar" ? "Switch the mentor to English" : "حوّل المرشد إلى العربية"}
            >
              {language === "ar" ? "English" : "العربية"}
            </button>
          </nav>
          <form
            className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm"
            onSubmit={(e) => {
              e.preventDefault();
              send();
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
                  send();
                }
              }}
              rows={1}
              maxLength={4000}
              dir="auto"
              placeholder={language === "en" ? "Write here…" : "اكتب هنا…"}
              className="max-h-40 min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 focus:outline-none field-sizing-content"
            />
            <button type="submit" aria-label="إرسال" disabled={busy || !text.trim()} className="btn-primary h-11 w-11 shrink-0 p-0">
              <SendIcon className="h-5 w-5 -scale-x-100" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function Bubble({ message, typing = false }: { message: ChatMessageView; typing?: boolean }) {
  if (message.role === "user") {
    return (
      <div className="flex justify-start">
        <div dir="auto" className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-ss-md bg-accent px-4 py-2.5 text-white">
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
        <div className="flex gap-1 px-2 py-1" role="status" aria-label="المرشد يكتب">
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
      return (
        <div dir="auto" className="max-w-[92%]">
          <MentorText text={part.text} />
        </div>
      );
    case "saying":
      return <SayingCard saying={part.saying} />;
    case "quran":
      return <QuranCard quote={part.quote} />;
    case "support":
      return <SupportCard kind={part.kind} />;
    case "proposal":
      return <ProposalChip proposal={part.proposal} />;
    case "card":
      return (
        <SessionCardView
          card={part.card}
          footer={
            <div className="flex flex-wrap gap-2 border-t border-line pt-3 print:hidden">
              <Link href={`/cards/${part.cardId}`} className="btn-secondary px-4 py-1.5 text-sm">
                احفظها PDF أو أرسلها إلى بريدي
              </Link>
            </div>
          }
        />
      );
    case "notice":
      return <Notice code={part.code} />;
  }
}
