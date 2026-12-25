"use client";

import { useEffect, useState } from "react";
import type { Season } from "@/lib/season";

/**
 * Winter snow over the page (with a sprinkle of gold confetti for New Year).
 * When the site opens, a burst of snowflakes falls across the whole screen once,
 * then a gentle snowfall keeps going. Fixed and pointer-events: none, so it never
 * shifts the layout or blocks a click; lighter on phones, off for reduced motion.
 */
type Bit = { left: number; delay: number; duration: number; size: number; drift: number; kind: "flake" | "dot" | "confetti"; color: string; burst: boolean };

const CONFETTI = ["#f5c542", "#fbbf24", "#fde68a", "#ff5c8a", "#f59e0b"];

function rand(i: number, n: number) {
  return (((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1) + 1) % 1;
}

function makeBits(season: "christmas" | "newyear", burstCount: number, steadyCount: number): Bit[] {
  const out: Bit[] = [];
  for (let i = 0; i < burstCount + steadyCount; i++) {
    const burst = i < burstCount;
    const r = (n: number) => rand(i, n);
    // Winter snow in both seasons; New Year mixes in a little gold confetti.
    const snow = season === "christmas" || r(8) > 0.25;
    out.push({
      left: r(1) * 100,
      // Burst: everything starts at the top within ~2.5s, so the screen fills as the page opens.
      // Steady: negative delays spread the flakes over the screen from the start.
      delay: burst ? r(2) * 2.5 : -r(2) * 16,
      duration: burst ? 5 + r(3) * 4 : snow ? 10 + r(3) * 10 : 8 + r(3) * 6,
      size: snow ? (r(7) > 0.45 ? 12 + r(4) * 16 : 4 + r(4) * 5) : 7 + r(4) * 6,
      drift: (r(5) - 0.5) * (burst ? 160 : 90),
      kind: snow ? (r(7) > 0.45 ? "flake" : "dot") : "confetti",
      color: snow ? (r(6) > 0.5 ? "#ffffff" : "#dbeafe") : CONFETTI[i % CONFETTI.length],
      burst,
    });
  }
  return out;
}

function Flake({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
      <path d="M12 5l-2-2M12 5l2-2M12 19l-2 2M12 19l2 2M5.9 8.5l-2.7-.7M5.9 8.5l-.7-2.7M18.1 15.5l2.7.7M18.1 15.5l.7 2.7M5.9 15.5l-.7 2.7M5.9 15.5l-2.7.7M18.1 8.5l.7-2.7M18.1 8.5l2.7-.7" />
    </svg>
  );
}

export function SeasonalEffects({ season }: { season: Season }) {
  const [bits, setBits] = useState<Bit[]>([]);

  useEffect(() => {
    if (!season || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const mobile = window.innerWidth < 768;
    setBits(makeBits(season, mobile ? 28 : 60, mobile ? 14 : 28));
    // Drop the opening burst once it has fallen, so only the gentle snowfall keeps running.
    const t = window.setTimeout(() => setBits((b) => b.filter((x) => !x.burst)), 12_000);
    return () => window.clearTimeout(t);
  }, [season]);

  if (!season || bits.length === 0) return null;

  return (
    <div className="sx-layer" aria-hidden="true">
      <style>{`
        .sx-layer{position:fixed;inset:0;pointer-events:none;z-index:45;overflow:hidden}
        .sx-bit{position:absolute;top:-40px;will-change:transform;animation-name:sx-fall;animation-timing-function:linear;animation-iteration-count:infinite}
        .sx-bit.sx-once{animation-iteration-count:1;animation-fill-mode:both}
        .sx-flake{filter:drop-shadow(0 0 2px rgba(59,130,246,.55)) drop-shadow(0 1px 1px rgba(30,64,175,.35));opacity:.95}
        .sx-dot{border-radius:50%;box-shadow:0 0 6px rgba(147,197,253,.95),0 0 1px rgba(30,64,175,.5);opacity:.9}
        @keyframes sx-fall{0%{transform:translate3d(0,-6vh,0) rotate(0)}100%{transform:translate3d(var(--dx),110vh,0) rotate(var(--rot))}}
        @media print{.sx-layer{display:none}}
      `}</style>
      {bits.map((b, i) => {
        const style = {
          left: `${b.left}%`,
          animationDuration: `${b.duration}s`,
          animationDelay: `${b.delay}s`,
          ["--dx" as string]: `${b.drift}px`,
          ["--rot" as string]: b.kind === "confetti" ? "720deg" : `${b.drift > 0 ? 220 : -220}deg`,
        };
        const cls = `sx-bit${b.burst ? " sx-once" : ""}`;
        if (b.kind === "flake")
          return (
            <span key={i} className={`${cls} sx-flake`} style={style}>
              <Flake size={b.size} color={b.color} />
            </span>
          );
        if (b.kind === "dot") return <span key={i} className={`${cls} sx-dot`} style={{ ...style, width: b.size, height: b.size, background: b.color }} />;
        return <span key={i} className={cls} style={{ ...style, width: b.size, height: b.size * 0.45, borderRadius: 2, background: b.color, opacity: 0.95 }} />;
      })}
    </div>
  );
}
