import Link from "next/link";
import { Dancing_Script } from "next/font/google";
import type { Season } from "@/lib/season";

const script = Dancing_Script({ subsets: ["latin"], weight: ["700"], display: "swap" });

/**
 * "Christmas & New Year Special Offer — FLAT 50% OFF On All Courses": the
 * client's festive artwork, drawn in code so it stays sharp on every screen and
 * the words stay real text. Everything is sized in container units, so the
 * whole graphic scales like a picture. Shown in the hero during the festive
 * season only (Christmas until 26 Dec, New Year until 4 Jan).
 */
export function FestiveOffer({ season }: { season: Season }) {
  if (!season) return null;
  return (
    <Link
      href="/courses"
      title="Christmas & New Year Special Offer: flat 50% off on all courses"
      aria-label="Christmas and New Year Special Offer: flat 50% off on all courses. Explore courses"
      className="festive-offer group mx-auto mt-5 block w-full max-w-[560px] [container-type:inline-size] sm:mt-7"
    >
      <span className="relative block aspect-[100/54] select-none">
        <style>{`
          .festive-offer .fo-gold{background:linear-gradient(180deg,#fff3b0 0%,#facc15 38%,#d4900c 70%,#fde68a 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
          .festive-offer .fo-band{background:linear-gradient(180deg,#fde68a 0%,#f5b82e 55%,#c98a0b 100%)}
          .festive-offer .fo-burst{animation:fo-burst 2.6s ease-in-out infinite;transform-origin:center}
          .festive-offer .fo-burst.b2{animation-delay:1.1s}
          @keyframes fo-burst{0%,100%{opacity:.55;transform:scale(.9)}50%{opacity:1;transform:scale(1.06)}}
          .festive-offer:hover .fo-badge{transform:translateY(-2px) scale(1.01)}
          @media (prefers-reduced-motion:reduce){.festive-offer .fo-burst{animation:none}}
        `}</style>

        {/* Fireworks */}
        <Burst className="fo-burst absolute top-[3%] left-[1%] w-[19%]" colors={["#f472b6", "#facc15", "#fb7185"]} />
        <Burst className="fo-burst b2 absolute top-[-2%] right-[3%] w-[16%]" colors={["#fb7185", "#fde047", "#f9a8d4"]} />

        {/* Snowflakes */}
        <Flake className="absolute top-[30%] left-[4%] w-[3.4%]" />
        <Flake className="absolute top-[8%] left-[78%] w-[2.6%]" />
        <Flake className="absolute top-[48%] right-[2%] w-[2.8%]" />

        {/* Snow on the ground */}
        <svg className="absolute inset-x-0 bottom-0 h-[20%] w-full" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden>
          <path d="M0 22 C40 8 80 14 120 18 C170 23 210 10 260 14 C310 18 350 6 400 16 L400 40 L0 40 Z" fill="#e8f0ff" />
          <path d="M0 28 C50 18 90 24 140 26 C200 29 240 18 290 22 C340 26 370 18 400 22 L400 40 L0 40 Z" fill="#fff" />
        </svg>

        {/* Gifts, left */}
        <Gifts className="absolute bottom-[5%] left-[0%] w-[22%]" />

        {/* Tree and snowman, right */}
        <Tree className="absolute right-[6%] bottom-[9%] w-[17%]" />
        <Snowman className="absolute right-[0%] bottom-[3%] w-[15%]" />

        {/* The offer badge */}
        <span className="fo-badge absolute top-[7%] bottom-[13%] left-[22%] w-[56%] transition-transform duration-300">
          <span
            className="absolute inset-0 rounded-[12cqw/9cqw] shadow-[0_1.6cqw_3cqw_rgba(127,29,29,.35)]"
            style={{
              background: "radial-gradient(120% 90% at 50% 20%, #e23b3b 0%, #b91c1c 55%, #7f1d1d 100%)",
              border: "0.7cqw solid #f5c542",
              boxShadow: "inset 0 0 0 0.5cqw rgba(127,29,29,.55), 0 1.6cqw 3cqw rgba(127,29,29,.35)",
            }}
          />
          {/* Snow on the badge top */}
          <svg className="absolute top-[-3%] left-[8%] w-[84%]" viewBox="0 0 200 14" aria-hidden>
            <path d="M0 9 C20 0 40 4 60 3 C80 2 100 8 120 5 C140 2 160 1 180 4 C190 5 196 7 200 9 C180 14 20 14 0 9 Z" fill="#fff" />
          </svg>

          <span className="relative flex h-full flex-col items-center justify-start pt-[4.5%] text-center">
            <span
              className={`${script.className} block leading-[0.92] text-white`}
              style={{ fontSize: "6.4cqw", textShadow: "0 0.4cqw 0 rgba(0,0,0,.25)" }}
            >
              Christmas &amp;
              <br />
              New Year
            </span>

            {/* Ribbon: Special Offer */}
            <Ribbon className="mt-[2.5%] w-[84%]" fontSize="3.5cqw">
              Special Offer
            </Ribbon>

            <span className="mt-[1%] flex items-start justify-center leading-none font-black">
              <span className="mt-[2.2cqw] mr-[0.6cqw] font-extrabold text-white" style={{ fontSize: "2.7cqw" }}>
                FLAT
              </span>
              <span className="fo-gold tracking-[-0.06em]" style={{ fontSize: "14.5cqw", filter: "drop-shadow(0 0.5cqw 0 rgba(90,20,0,.45))" }}>
                50
              </span>
              <span className="ml-[0.4cqw] flex flex-col items-start">
                <span className="fo-gold" style={{ fontSize: "7.4cqw", filter: "drop-shadow(0 0.4cqw 0 rgba(90,20,0,.45))" }}>
                  %
                </span>
                <span className="-mt-[0.4cqw] font-extrabold text-white" style={{ fontSize: "4.2cqw" }}>
                  OFF
                </span>
              </span>
            </span>
          </span>

          {/* Ribbon: On All Courses, across the badge's foot */}
          <Ribbon className="absolute bottom-[-5%] left-1/2 w-[92%] -translate-x-1/2" fontSize="3.5cqw">
            On All Courses
          </Ribbon>

          {/* Santa hat on the corner */}
          <SantaHat className="absolute top-[-13%] left-[-9%] w-[27%] -rotate-[22deg]" />
        </span>
      </span>
    </Link>
  );
}

function Ribbon({ children, className = "", fontSize }: { children: React.ReactNode; className?: string; fontSize: string }) {
  return (
    <span className={`block ${className.includes("absolute") ? "" : "relative "}${className}`}>
      {/* tails */}
      <span className="absolute top-[22%] left-[-5%] h-full w-[14%] bg-[#b7790a]" style={{ clipPath: "polygon(0 0,100% 0,100% 100%,0 100%,30% 50%)" }} />
      <span className="absolute top-[22%] right-[-5%] h-full w-[14%] bg-[#b7790a]" style={{ clipPath: "polygon(0 0,100% 0,70% 50%,100% 100%,0 100%)" }} />
      <span
        className="fo-band relative block rounded-[0.8cqw] py-[0.9cqw] font-extrabold tracking-wide text-[#7f1d1d] shadow-[0_0.6cqw_1.2cqw_rgba(0,0,0,.25)]"
        style={{ fontSize }}
      >
        {children}
      </span>
    </span>
  );
}

function Burst({ className, colors }: { className: string; colors: string[] }) {
  const rays = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r1 = i % 2 ? 14 : 10;
    const r2 = i % 2 ? 44 : 36;
    return (
      <line
        key={i}
        x1={50 + Math.cos(a) * r1}
        y1={50 + Math.sin(a) * r1}
        x2={50 + Math.cos(a) * r2}
        y2={50 + Math.sin(a) * r2}
        stroke={colors[i % colors.length]}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="5 3"
      />
    );
  });
  return (
    <svg className={className} viewBox="0 0 100 100" aria-hidden>
      {rays}
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        return <circle key={i} cx={50 + Math.cos(a) * 47} cy={50 + Math.sin(a) * 47} r="1.8" fill={colors[(i + 1) % colors.length]} />;
      })}
      <circle cx="50" cy="50" r="3" fill="#fff" />
    </svg>
  );
}

function Flake({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" aria-hidden style={{ filter: "drop-shadow(0 0 2px rgba(59,130,246,.6))" }}>
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
    </svg>
  );
}

function SantaHat({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 120 100" aria-hidden style={{ filter: "drop-shadow(0 4px 6px rgba(0,0,0,.3))" }}>
      <path d="M16 74 C22 36 52 10 86 12 C102 13 112 26 108 44 C104 58 96 62 98 74 Z" fill="#dc2626" />
      <path d="M52 22 C66 15 82 15 94 20" stroke="#f87171" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".6" />
      <path d="M30 70 C40 50 60 38 80 34" stroke="#991b1b" strokeWidth="4" fill="none" opacity=".35" />
      <circle cx="108" cy="46" r="12" fill="#fff" />
      <rect x="8" y="66" width="98" height="24" rx="12" fill="#fff" />
      <rect x="8" y="80" width="98" height="10" rx="5" fill="#e2e8f0" />
    </svg>
  );
}

function Gifts({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 130 100" aria-hidden style={{ filter: "drop-shadow(0 4px 5px rgba(0,0,0,.22))" }}>
      {/* back: white box, red ribbon */}
      <rect x="10" y="34" width="62" height="58" rx="3" fill="#fff" />
      <rect x="10" y="34" width="62" height="58" rx="3" fill="url(#gshade)" />
      <rect x="36" y="34" width="10" height="58" fill="#dc2626" />
      <rect x="6" y="28" width="70" height="12" rx="2" fill="#f8fafc" stroke="#e2e8f0" />
      <rect x="36" y="28" width="10" height="12" fill="#dc2626" />
      <path d="M41 28 C28 10 14 18 22 26 C26 30 36 29 41 28 Z" fill="#ef4444" />
      <path d="M41 28 C54 10 68 18 60 26 C56 30 46 29 41 28 Z" fill="#ef4444" />
      <circle cx="41" cy="27" r="4" fill="#b91c1c" />
      {/* front: red box, gold ribbon */}
      <rect x="62" y="56" width="56" height="40" rx="3" fill="#dc2626" />
      <rect x="85" y="56" width="9" height="40" fill="#facc15" />
      <rect x="58" y="50" width="64" height="10" rx="2" fill="#ef4444" />
      <rect x="85" y="50" width="9" height="10" fill="#facc15" />
      <path d="M89.5 50 C78 36 66 42 73 49 C76 52 85 51 89.5 50 Z" fill="#fbbf24" />
      <path d="M89.5 50 C101 36 113 42 106 49 C103 52 94 51 89.5 50 Z" fill="#fbbf24" />
      <circle cx="89.5" cy="49.5" r="3.4" fill="#d97706" />
      {/* pine sprig */}
      <path d="M0 96 C10 84 22 82 34 88" stroke="#166534" strokeWidth="5" fill="none" strokeLinecap="round" />
      <circle cx="16" cy="88" r="4" fill="#dc2626" />
      <defs>
        <linearGradient id="gshade" x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".08" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function Tree({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 100 140" aria-hidden style={{ filter: "drop-shadow(0 4px 5px rgba(0,0,0,.25))" }}>
      <rect x="44" y="118" width="12" height="16" fill="#7c2d12" />
      <path d="M50 30 L86 122 L14 122 Z" fill="#15803d" />
      <path d="M50 22 L78 92 L22 92 Z" fill="#16a34a" />
      <path d="M50 14 L70 64 L30 64 Z" fill="#22c55e" />
      {/* snow tips */}
      <path d="M22 92 C30 88 40 94 50 90 C60 94 70 88 78 92" stroke="#fff" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M14 122 C26 116 38 124 50 118 C62 124 74 116 86 122" stroke="#fff" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      {/* lights + ornaments */}
      <path d="M34 56 Q50 66 66 54 M26 84 Q50 98 74 82 M20 112 Q50 126 80 110" stroke="#fde68a" strokeWidth="1.2" fill="none" />
      {[
        [40, 60, "#dc2626"], [60, 58, "#facc15"], [34, 88, "#facc15"], [52, 92, "#dc2626"], [68, 86, "#3b82f6"],
        [28, 114, "#dc2626"], [46, 118, "#facc15"], [64, 116, "#dc2626"], [78, 112, "#facc15"],
      ].map(([x, y, c], i) => (
        <circle key={i} cx={x as number} cy={y as number} r="3.6" fill={c as string} />
      ))}
      {/* star */}
      <path d="M50 2 L54 11 L64 11 L56 17 L59 27 L50 21 L41 27 L44 17 L36 11 L46 11 Z" fill="#facc15" stroke="#d97706" strokeWidth="1" />
    </svg>
  );
}

function Snowman({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 90 120" aria-hidden style={{ filter: "drop-shadow(0 4px 5px rgba(0,0,0,.2))" }}>
      <path d="M12 60 L2 48 M8 54 L2 56" stroke="#7c2d12" strokeWidth="3" strokeLinecap="round" />
      <path d="M78 60 L88 48 M82 54 L88 56" stroke="#7c2d12" strokeWidth="3" strokeLinecap="round" />
      <circle cx="45" cy="88" r="30" fill="#fff" />
      <circle cx="45" cy="50" r="22" fill="#fff" />
      <circle cx="45" cy="50" r="22" fill="url(#sshade)" />
      <circle cx="45" cy="88" r="30" fill="url(#sshade)" />
      {/* beanie */}
      <path d="M24 38 C24 18 66 18 66 38 Z" fill="#dc2626" />
      <rect x="21" y="34" width="48" height="9" rx="4.5" fill="#fff" />
      <circle cx="45" cy="16" r="6" fill="#fff" />
      {/* face */}
      <circle cx="37" cy="49" r="2.6" fill="#1f2937" />
      <circle cx="53" cy="49" r="2.6" fill="#1f2937" />
      <path d="M45 54 L58 58 L45 59 Z" fill="#f97316" />
      <path d="M37 62 Q45 67 53 62" stroke="#1f2937" strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* scarf */}
      <path d="M24 68 C34 74 56 74 66 68 L66 76 C56 81 34 81 24 76 Z" fill="#dc2626" />
      <path d="M54 76 L60 100 L50 100 L47 78 Z" fill="#b91c1c" />
      {/* buttons */}
      <circle cx="45" cy="86" r="2.6" fill="#1f2937" />
      <circle cx="45" cy="98" r="2.6" fill="#1f2937" />
      <defs>
        <radialGradient id="sshade" cx=".35" cy=".3" r=".8">
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#93c5fd" stopOpacity=".45" />
        </radialGradient>
      </defs>
    </svg>
  );
}
