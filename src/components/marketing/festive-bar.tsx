import Link from "next/link";
import { newYearNumber, type Season } from "@/lib/season";

/** A seasonal offer shown in place of the greeting (the client's own wording). */
export type FestiveOffer = { headline: string; deal: string; terms: string; ctaLabel: string };

/**
 * Material Icons (baseline set, Apache 2.0), drawn inline so the strip needs no
 * icon font: ac_unit, card_giftcard, local_offer and arrow_forward.
 */
const MI = {
  ac_unit:
    "M22 11h-4.17l3.24-3.24-1.41-1.42L15 11h-2V9l4.66-4.66-1.42-1.41L13 6.17V2h-2v4.17L7.76 2.93 6.34 4.34 11 9v2H9L4.34 6.34 2.93 7.76 6.17 11H2v2h4.17l-3.24 3.24 1.41 1.42L9 13h2v2l-4.66 4.66 1.42 1.41L11 17.83V22h2v-4.17l3.24 3.24 1.42-1.41L13 15v-2h2l4.66 4.66 1.41-1.42L17.83 13H22z",
  card_giftcard:
    "M20 6h-2.18c.11-.31.18-.65.18-1 0-1.66-1.34-3-3-3-1.05 0-1.96.54-2.5 1.35l-.5.67-.5-.68C10.96 2.54 10.05 2 9 2 7.34 2 6 3.34 6 5c0 .35.07.69.18 1H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-5-2c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zM9 4c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm11 15H4v-2h16v2zm0-5H4V8h5.08L7 10.83 8.62 12 11 8.76l1-1.36 1 1.36L15.38 12 17 10.83 14.92 8H20v6z",
  local_offer:
    "M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z",
  arrow_forward: "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z",
};

function Icon({ name, className = "" }: { name: keyof typeof MI; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`inline-block h-[1.15em] w-[1.15em] shrink-0 fill-current ${className}`}>
      <path d={MI[name]} />
    </svg>
  );
}

/** Festive strip above the header. Server-rendered, so it is part of the page from the first paint (no layout shift). */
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

      {/* One text size throughout the strip: 12px on phones, 13px from tablets up. */}
      {offer ? (
        <Link
          href={ctaHref}
          title={`${offer.headline} ${offer.deal} ${offer.terms}`}
          className="group relative mx-auto flex max-w-7xl flex-col items-center justify-center gap-1 px-3 pb-2 pt-1.5 text-center text-[12px] leading-tight sm:flex-row sm:gap-3 sm:px-10 sm:py-2 sm:text-[13px]"
        >
          <span className="flex items-center gap-1.5 font-bold tracking-wide">
            <Icon name="ac_unit" className="text-sky-200" />
            <span className="fb-shine">{offer.headline}</span>
            <Icon name="card_giftcard" className="text-yellow-300" />
          </span>
          <span aria-hidden="true" className="hidden h-3.5 w-px bg-white/40 sm:block" />
          <span className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-yellow-300 px-2 py-px font-extrabold text-red-800 shadow-[0_0_10px_rgba(253,224,71,.6)]">
              <Icon name="local_offer" />
              {offer.deal}
            </span>
            <span>{offer.terms}</span>
          </span>
          <span className="absolute right-3 top-1/2 hidden h-6 w-6 -translate-y-1/2 place-items-center rounded-full bg-white/20 transition group-hover:translate-x-0.5 group-hover:bg-white/30 sm:grid">
            <Icon name="arrow_forward" />
          </span>
        </Link>
      ) : (
        <div className="relative mx-auto flex max-w-7xl items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-[12px] leading-tight sm:text-[13px]">
          <Icon name="ac_unit" className="text-sky-200" />
          <p>
            <strong className="fb-shine font-bold tracking-wide">{title}!</strong>
            <span className="hidden text-white/85 sm:inline"> — {line}</span>
          </p>
          <Link href={ctaHref} title={ctaLabel} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-3 py-1 font-semibold ring-1 ring-white/30 transition hover:bg-white/25">
            {ctaLabel} <Icon name="arrow_forward" />
          </Link>
        </div>
      )}
    </div>
  );
}
