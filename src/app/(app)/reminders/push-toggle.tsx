"use client";

import { useEffect, useState } from "react";

type Status = "unsupported" | "ios_needs_install" | "denied" | "off" | "on" | "working" | "server_off";

function base64ToUint8(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function PushToggle({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  const [status, setStatus] = useState<Status>("working");

  useEffect(() => {
    (async () => {
      if (!vapidPublicKey) return setStatus("server_off");
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setStatus(isIos && !standalone ? "ios_needs_install" : "unsupported");
      if (Notification.permission === "denied") return setStatus("denied");
      const reg = await navigator.serviceWorker.ready;
      setStatus((await reg.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setStatus("unsupported"));
  }, [vapidPublicKey]);

  async function enable() {
    setStatus("working");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setStatus(permission === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToUint8(vapidPublicKey!) });
      const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
      setStatus(res.ok ? "on" : "off");
    } catch {
      setStatus("off");
    }
  }

  async function disable() {
    setStatus("working");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) });
      await sub.unsubscribe();
    }
    setStatus("off");
  }

  const messages: Record<Status, string> = {
    unsupported: "هذا المتصفح لا يدعم الإشعارات. يمكنك اختيار التذكير بالبريد.",
    ios_needs_install: "على الآيفون تعمل الإشعارات بعد إضافة التطبيق إلى الشاشة الرئيسية (زر المشاركة ← إضافة إلى الشاشة الرئيسية) وفتحه من الأيقونة.",
    denied: "الإشعارات متوقفة لهذا التطبيق في إعدادات المتصفح أو الهاتف. فعّلها من هناك.",
    off: "فعّل الإشعارات على هذا الجهاز لتصلك التذكيرات.",
    on: "الإشعارات مفعّلة على هذا الجهاز.",
    working: "…",
    server_off: "الإشعارات غير مفعّلة على الخادم بعد.",
  };

  return (
    <div className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 ${status === "on" ? "bg-accent-soft" : "bg-gold-soft"}`}>
      <p className="text-sm">{messages[status]}</p>
      {status === "off" && (
        <button className="btn-primary shrink-0 px-4 py-1.5 text-sm" onClick={enable}>
          فعّل
        </button>
      )}
      {status === "on" && (
        <button className="btn-ghost shrink-0 px-4 py-1.5 text-sm" onClick={disable}>
          إيقاف
        </button>
      )}
    </div>
  );
}
