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
      className="festive-bar relative overflow-hidden text-white"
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
        <div className="relative mx-auto flex max-w-7xl items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-xs sm:text-sm">
          <span aria-hidden="true" className="text-base leading-none sm:text-lg">🎅</span>
          <p className="leading-snug">
            <strong className="fb-shine hidden font-bold tracking-wide md:inline">{offer.headline} </strong>
            <span aria-hidden="true" className="hidden md:inline">🎁 </span>
            <span className="mx-1 inline-block rounded-md bg-yellow-300 px-1.5 py-0.5 font-extrabold text-red-800 shadow-sm">{offer.deal}</span>
            <span className="font-semibold">{offer.terms}</span>
          </p>
          <Link href={ctaHref} title={`${offer.ctaLabel} – ${offer.deal} ${offer.terms}`} className="shrink-0 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-red-700 shadow-sm transition hover:bg-yellow-100 sm:text-xs">
            {offer.ctaLabel} →
          </Link>
        </div>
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
