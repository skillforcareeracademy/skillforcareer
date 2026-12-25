import Link from "next/link";
import { newYearNumber, type Season } from "@/lib/season";

/** Festive strip above the header. Server-rendered, so it is part of the page from the first paint (no layout shift). */
/** A seasonal offer shown in place of the greeting (the client's own wording). */
export type FestiveOffer = { headline: string; deal: string; terms: string; ctaLabel: string };

export function FestiveBar({ season, brand, ctaHref, ctaLabel, offer }: { season: Season; brand: string; ctaHref: string; ctaLabel: string; offer?: FestiveOffer | null }) {
  if (!season) return null;
  const xmas = season === "christmas";
  const title = xmas ? "Merry Christmas" : `Happy New Year ${newYearNumber()}`;
  const line = xmas ? `Warm wishes from all of us at ${brand}` : `Start the year strong with ${brand}`;
  return (
    <div
      className="festive-bar relative z-[46] overflow-hidden text-white"
      style={{
        background: xmas
          ? "linear-gradient(90deg,#7f1d1d 0%,#b91c1c 35%,#15803d 65%,#14532d 100%)"
          : "linear-gradient(90deg,#0b1026 0%,#312e81 40%,#6d28d9 70%,#0b1026 100%)",
      }}
    >
      <style>{`
        .festive-bar .fb-spark{position:absolute;border-radius:50%;background:#fff;opacity:.0;animation:fb-twinkle 3s ease-in-out infinite}
        @keyframes fb-twinkle{0%,100%{opacity:0;transform:scale(.6)}50%{opacity:.85;transform:scale(1)}}
        .festive-bar .fb-shine{background:linear-gradient(90deg,#fff 0%,${xmas ? "#fde68a" : "#facc15"} 50%,#fff 100%);background-size:200% auto;-webkit-background-clip:text;background-clip:text;color:transparent;animation:fb-shine 4s linear infinite}
        @keyframes fb-shine{to{background-position:200% center}}
        .festive-bar::after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;background:repeating-linear-gradient(135deg,#fff 0 8px,#dc2626 8px 16px);opacity:.9}
        @media (prefers-reduced-motion:reduce){.festive-bar .fb-spark,.festive-bar .fb-shine{animation:none}.festive-bar .fb-spark{opacity:.5}}
      `}</style>
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          aria-hidden="true"
          className="fb-spark"
          style={{ left: `${(i * 7.3 + 3) % 100}%`, top: `${(i * 37) % 80 + 10}%`, width: i % 3 ? 3 : 4, height: i % 3 ? 3 : 4, animationDelay: `${(i % 7) * 0.45}s`, background: xmas ? "#fff" : "#fde68a" }}
        />
      ))}
      {offer ? (
        <Link
          href={ctaHref}
          title={`${offer.headline} ${offer.deal} ${offer.terms}`}
          className="group relative mx-auto flex max-w-7xl flex-col items-center justify-center gap-1 px-3 pb-2 pt-1.5 text-center sm:flex-row sm:gap-3 sm:px-10 sm:py-2"
        >
          <span className="flex items-center gap-1.5 text-[12.5px] font-extrabold leading-tight tracking-wide sm:text-[13.5px]">
            <span aria-hidden="true" className="text-sm sm:text-base">🎅</span>
            <span className="fb-shine">{offer.headline}</span>
            <span aria-hidden="true" className="text-sm sm:text-base">🎁</span>
          </span>
          <span aria-hidden="true" className="hidden h-4 w-px bg-white/40 sm:block" />
          <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-[11.5px] font-semibold leading-tight sm:text-[13px]">
            <span className="rounded-full bg-yellow-300 px-2 py-px text-[11.5px] font-black text-red-800 shadow-[0_0_12px_rgba(253,224,71,.65)] sm:text-[13px]">{offer.deal}</span>
            <span>{offer.terms}</span>
          </span>
          <span aria-hidden="true" className="absolute right-3 top-1/2 hidden h-6 w-6 sm:grid -translate-y-1/2 place-items-center rounded-full bg-white/20 text-sm transition group-hover:translate-x-0.5 group-hover:bg-white/30">→</span>
        </Link>
      ) : (
      <div className="relative mx-auto flex max-w-7xl items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-xs sm:text-sm">
        <span aria-hidden="true" className="text-base leading-none sm:text-lg">🎄</span>
        <p className="leading-snug">
          <strong className="fb-shine font-bold tracking-wide">{title}!</strong>
          <span className="hidden text-white/85 sm:inline"> — {line}</span>
        </p>
        <Link href={ctaHref} title={ctaLabel} className="shrink-0 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold ring-1 ring-white/30 transition hover:bg-white/25 sm:text-xs">
          {ctaLabel} →
        </Link>
        <span aria-hidden="true" className="hidden text-base leading-none sm:inline sm:text-lg">{xmas ? "🎅" : "🥂"}</span>
      </div>
      )}
    </div>
  );
}
