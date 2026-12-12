import Link from "next/link";
import { BellIcon, CardIcon, ChatIcon, HomeIcon, SettingsIcon } from "./icons";
import { NavLink } from "./nav-link";

const NAV = [
  { href: "/home", label: "الرئيسية", Icon: HomeIcon },
  { href: "/chat", label: "الجلسات", Icon: ChatIcon },
  { href: "/cards", label: "الخلاصات", Icon: CardIcon },
  { href: "/reminders", label: "التذكيرات", Icon: BellIcon },
  { href: "/settings", label: "الإعدادات", Icon: SettingsIcon },
];

export function AppShell({ appName, isReviewer, children }: { appName: string; isReviewer: boolean; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line/70 bg-paper/90 px-5 py-3 backdrop-blur pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/home" className="text-lg font-semibold text-accent">
          {appName}
        </Link>
        <div className="flex items-center gap-1">
          {isReviewer && (
            <Link href="/console" className="btn-ghost px-3 py-1.5 text-sm">
              لوحة المراجعة
            </Link>
          )}
          <Link href="/donate" className="btn-ghost px-3 py-1.5 text-sm">
            ادعم المشروع
          </Link>
        </div>
      </header>
      <main className="flex-1 px-4 pb-28 pt-5 sm:px-6">{children}</main>
      <nav
        aria-label="التنقل الرئيسي"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="mx-auto grid max-w-2xl grid-cols-5">
          {NAV.map(({ href, label, Icon }) => (
            <li key={href}>
              <NavLink href={href}>
                <Icon className="h-6 w-6" />
                <span className="text-[0.7rem]">{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
