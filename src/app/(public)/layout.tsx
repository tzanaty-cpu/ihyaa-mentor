import Link from "next/link";
import { appName as getAppName } from "@/lib/app-config";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const appName = getAppName();
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="text-xl font-semibold text-accent">
          {appName}
        </Link>
        <nav className="flex gap-1 text-sm">
          <Link href="/about" className="btn-ghost px-3 py-1.5">
            عن التطبيق
          </Link>
        </nav>
      </header>
      <main className="flex-1 pb-12">{children}</main>
      <footer className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line py-5 text-sm text-muted">
        <Link href="/privacy">الخصوصية</Link>
        <Link href="/terms">الشروط</Link>
        <span>بالشراكة مع إحياء · مؤسسة الدكتور حسن عباس زكي للتنمية</span>
      </footer>
    </div>
  );
}
