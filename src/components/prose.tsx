export function Prose({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ms-5 [&_ul]:list-disc [&_ul]:space-y-1">
      {children}
    </div>
  );
}

export function DraftBanner() {
  return (
    <p role="note" className="rounded-xl border border-gold/40 bg-gold-soft px-4 py-2 text-sm">
      مسودة: النص ده لسه بيتراجع من محامٍ مختص بحماية البيانات قبل الإطلاق.
    </p>
  );
}
