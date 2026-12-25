import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The picture a shared skillforcareer.com link shows (1200×630) — built like an
 * ad: the offer and a call to action on the left, real Indian learners on the right.
 *
 *   /share-image/christmas-2026   Christmas card
 *   /share-image/newyear-2027     New Year card
 *   /share-image/default-v2       the rest of the year
 *
 * The theme lives in the address (see lib/share-card), so each card is its own
 * URL and can be cached for good; a new season means a new URL.
 * Photos: Pexels (free for commercial use), cropped into public/images/share.
 */

const W = 1200;
const H = 630;
const PINK = "#e11d6b";
const COURSES = ["Medical Coding", "Digital Marketing", "Full-Stack Development", "Data Analysis", "Spoken English"];

const file = (p: string) => readFile(join(process.cwd(), p)).catch(() => null);
const dataUri = (b: Buffer | null, type: string) => (b ? `data:${type};base64,${b.toString("base64")}` : null);

function Snowflake({ size, opacity = 1 }: { size: number; opacity?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" style={{ opacity }}>
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
      <path d="M12 5l-2-2M12 5l2-2M12 19l-2 2M12 19l2 2M5.9 8.5l-2.7-.7M5.9 8.5l-.7-2.7M18.1 15.5l2.7.7M18.1 15.5l.7 2.7M5.9 15.5l-.7 2.7M5.9 15.5l-2.7.7M18.1 8.5l.7-2.7M18.1 8.5l2.7-.7" />
    </svg>
  );
}

function TreeIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <polygon points="12,1 13.2,4 16.4,4 13.8,5.9 14.8,9 12,7.1 9.2,9 10.2,5.9 7.6,4 10.8,4" fill="#facc15" />
      <polygon points="12,6 17,12 7,12" fill="#22c55e" />
      <polygon points="12,9 19,17 5,17" fill="#16a34a" />
      <polygon points="12,13 21,22 3,22" fill="#15803d" />
      <circle cx="10" cy="15" r="1.1" fill="#ef4444" />
      <circle cx="14.5" cy="19" r="1.1" fill="#facc15" />
      <circle cx="9" cy="20" r="1.1" fill="#3b82f6" />
    </svg>
  );
}

function Ornament({ color, size, line }: { color: string; size: number; line: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div style={{ display: "flex", width: 2, height: line, background: "rgba(255,255,255,.7)" }} />
      <div style={{ display: "flex", width: size * 0.36, height: size * 0.2, background: "#facc15", borderRadius: 3 }} />
      <div style={{ display: "flex", width: size, height: size, borderRadius: size, background: `radial-gradient(circle at 35% 30%, #ffffffaa 0%, ${color} 35%, ${color} 100%)`, boxShadow: "0 6px 14px rgba(0,0,0,.35)" }} />
    </div>
  );
}

function Firework({ size, color }: { size: number; color: string }) {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `M${50 + Math.cos(a) * 14} ${50 + Math.sin(a) * 14}L${50 + Math.cos(a) * 46} ${50 + Math.sin(a) * 46}`;
  }).join("");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <path d={rays} stroke={color} strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="50" cy="50" r="6" fill={color} />
    </svg>
  );
}

function Star({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24">
      <path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.7 7-6.3-3.9-6.3 3.9 1.7-7L2 9.5l7.1-.6z" fill={color} />
    </svg>
  );
}

const SNOW: [number, number, number, number][] = [
  [28, 210, 22, 0.55], [600, 40, 26, 0.7], [560, 300, 16, 0.45], [610, 560, 22, 0.6], [1160, 20, 22, 0.7],
  [1150, 600, 18, 0.55], [300, 600, 14, 0.4], [470, 150, 14, 0.4], [20, 600, 20, 0.5], [655, 200, 18, 0.5],
];

export async function GET(req: Request, { params }: { params: Promise<{ theme: string }> }) {
  const { theme: raw } = await params;

  // A pre-made JPEG (~100 KB, made by scripts/render-share-cards.mjs) wins: the
  // drawn PNG is ~650 KB, and WhatsApp drops preview pictures much over 300 KB.
  // `?draw=1` skips it — that is how the script gets the drawing to convert.
  if (/^[a-z0-9-]+$/.test(raw) && new URL(req.url).searchParams.get("draw") !== "1") {
    const ready = await file(`public/images/share/cards/${raw}.jpg`);
    if (ready) {
      return new Response(new Uint8Array(ready), {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable" },
      });
    }
  }
  const theme = raw.startsWith("christmas") ? "christmas" : raw.startsWith("newyear") ? "newyear" : "default";
  const year = Number(raw.split("-")[1]) || new Date().getFullYear();

  const [logo, photo, f500, f700, f800] = await Promise.all([
    file("public/images/brand/logo.png"),
    file(`public/images/share/learners-${theme}.jpg`),
    file("public/og-fonts/Inter-500.ttf"),
    file("public/og-fonts/Inter-700.ttf"),
    file("public/og-fonts/Inter-800.ttf"),
  ]);
  const fonts = [
    f500 && { name: "Inter", data: f500, weight: 500 as const, style: "normal" as const },
    f700 && { name: "Inter", data: f700, weight: 700 as const, style: "normal" as const },
    f800 && { name: "Inter", data: f800, weight: 800 as const, style: "normal" as const },
  ].filter(Boolean) as { name: string; data: Buffer; weight: 500 | 700 | 800; style: "normal" }[];
  const logoSrc = dataUri(logo, "image/png");
  const photoSrc = dataUri(photo, "image/jpeg");

  const xmas = theme === "christmas";
  const offer = (xmas || theme === "newyear") && raw.endsWith("-offer"); // the client's 50% OFF offer (Christmas & New Year)
  const ny = theme === "newyear";
  const dark = xmas || ny;

  const palette = xmas
    ? { bg: "linear-gradient(135deg, #0b1736 0%, #142a63 50%, #0f3d2e 100%)", accent: "#facc15", badgeBg: "#dc2626", badgeFg: "white", cta: "#facc15", ctaFg: "#0b1736", frame: "#ffffff" }
    : ny
      ? { bg: "linear-gradient(135deg, #0b1026 0%, #2a1a5e 50%, #4c1d95 100%)", accent: "#fde68a", badgeBg: "#facc15", badgeFg: "#1e1b4b", cta: "#facc15", ctaFg: "#1e1b4b", frame: "#fde68a" }
      : { bg: "linear-gradient(135deg, #fff1f7 0%, #fff7fb 50%, #f3e8ff 100%)", accent: PINK, badgeBg: PINK, badgeFg: "white", cta: PINK, ctaFg: "white", frame: "#ffffff" };

  const text = dark ? "white" : "#140a1f";
  const sub = dark ? "rgba(255,255,255,.85)" : "#4b3b55";

  const badge = offer ? (xmas ? "CHRISTMAS SPECIAL · LIMITED TIME" : "NEW YEAR SPECIAL · LIMITED TIME") : xmas ? "CHRISTMAS ADMISSIONS OPEN" : ny ? `NEW YEAR ${year} ADMISSIONS OPEN` : "ADMISSIONS OPEN";

  const Headline = xmas ? (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", fontSize: 66, fontWeight: 800, lineHeight: 1, color: "white", letterSpacing: -1, whiteSpace: "nowrap" }}>Merry Christmas</div>
      <div style={{ display: "flex", fontSize: 32, fontWeight: 800, lineHeight: 1.15, marginTop: 12, color: palette.accent, whiteSpace: "nowrap" }}>{offer ? "Santa's got a special gift for you!" : "Gift yourself a career-ready skill"}</div>
    </div>
  ) : ny ? (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", fontSize: 52, fontWeight: 800, lineHeight: 1, color: palette.accent, letterSpacing: -1, whiteSpace: "nowrap" }}>Happy New Year {year}</div>
      <div style={{ display: "flex", fontSize: 32, fontWeight: 800, lineHeight: 1.15, marginTop: 12, color: "white", whiteSpace: "nowrap" }}>{offer ? "Special offer: 50% OFF all courses" : "New year. New skill. New career."}</div>
    </div>
  ) : (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", fontSize: 50, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1, color: text, whiteSpace: "nowrap" }}>Apke Paas JOB Ki Nhi,</div>
      <div style={{ display: "flex", fontSize: 50, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1, color: text, whiteSpace: "nowrap" }}>
        <span style={{ color: PINK }}>SKILL</span>
        <span style={{ marginLeft: 18 }}>Ki Kami Hai.</span>
      </div>
    </div>
  );

  return new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", position: "relative", fontFamily: "Inter", background: palette.bg, overflow: "hidden" }}>
        {/* Soft glows */}
        <div style={{ position: "absolute", left: -120, top: -160, width: 520, height: 520, borderRadius: 520, display: "flex", background: dark ? "radial-gradient(circle, rgba(255,255,255,.10) 0%, rgba(255,255,255,0) 70%)" : "radial-gradient(circle, rgba(225,29,107,.16) 0%, rgba(225,29,107,0) 70%)" }} />
        <div style={{ position: "absolute", right: -80, bottom: -200, width: 640, height: 640, borderRadius: 640, display: "flex", background: xmas ? "radial-gradient(circle, rgba(220,38,38,.28) 0%, rgba(220,38,38,0) 70%)" : ny ? "radial-gradient(circle, rgba(250,204,21,.22) 0%, rgba(250,204,21,0) 70%)" : "radial-gradient(circle, rgba(168,85,247,.18) 0%, rgba(168,85,247,0) 70%)" }} />

        {dark && SNOW.map(([x, y, s, o], i) => (
          <div key={i} style={{ position: "absolute", left: x, top: y, display: "flex" }}><Snowflake size={s} opacity={o} /></div>
        ))}
        {ny && (
          <>
            <div style={{ position: "absolute", left: 590, top: 380, display: "flex" }}><Firework size={120} color="#f472b6" /></div>
            <div style={{ position: "absolute", left: 1080, top: 250, display: "flex" }}><Firework size={110} color="#60a5fa" /></div>
          </>
        )}

        {/* Left: the offer */}
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 650, height: H, padding: "44px 0 44px 60px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            {logoSrc && (
              <div style={{ display: "flex", padding: dark ? "12px 18px" : 0, borderRadius: 18, background: dark ? "white" : "transparent", boxShadow: dark ? "0 10px 24px rgba(0,0,0,.25)" : "none" }}>
                <img src={logoSrc} width={dark ? 200 : 230} height={dark ? 55 : 63} alt="" />
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignSelf: "flex-start", alignItems: "center", gap: 10, padding: "8px 18px 8px 12px", borderRadius: 999, background: palette.badgeBg, color: palette.badgeFg, fontSize: 20, fontWeight: 800, letterSpacing: 1.5 }}>
              {xmas ? <TreeIcon size={26} /> : <Star size={22} color={ny ? "#1e1b4b" : "white"} />}
              {badge}
            </div>
            {Headline}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, maxWidth: 580 }}>
              {COURSES.map((c) => (
                <div key={c} style={{ display: "flex", padding: "6px 13px", borderRadius: 999, fontSize: 17, fontWeight: 700, color: dark ? "white" : "#3b0d2c", background: dark ? "rgba(255,255,255,.13)" : "white", border: dark ? "1px solid rgba(255,255,255,.28)" : "1px solid #f3c6da" }}>
                  {c}
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: offer ? "16px 24px" : "16px 30px", borderRadius: 16, background: palette.cta, color: palette.ctaFg, fontSize: offer ? 26 : 28, fontWeight: 800, whiteSpace: "nowrap", boxShadow: "0 12px 28px rgba(0,0,0,.28)" }}>
              {offer ? "Grab 50% OFF →" : "Enroll Now →"}
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: text }}>www.skillforcareer.com</div>
              <div style={{ display: "flex", fontSize: 18, fontWeight: 500, color: sub }}>Live · Offline · Recorded classes</div>
            </div>
          </div>
        </div>

        {/* Right: real learners */}
        <div style={{ position: "absolute", left: 690, top: 36, width: 470, height: 558, display: "flex" }}>
          <div style={{ display: "flex", width: 470, height: 558, borderRadius: 30, overflow: "hidden", border: `6px solid ${palette.frame}`, boxShadow: "0 24px 50px rgba(0,0,0,.35)", background: "#ddd" }}>
            {photoSrc && <img src={photoSrc} width={470} height={558} style={{ objectFit: "cover" }} alt="" />}
          </div>

          {xmas && (
            <div style={{ position: "absolute", left: 30, top: -36, width: 410, display: "flex", justifyContent: "space-between" }}>
              <Ornament color="#dc2626" size={34} line={44} />
              <Ornament color="#facc15" size={26} line={24} />
              <Ornament color="#16a34a" size={38} line={60} />
              <Ornament color="#2563eb" size={28} line={30} />
              <Ornament color="#dc2626" size={32} line={50} />
            </div>
          )}

          {offer && (
            <div style={{ position: "absolute", left: -58, top: 120, width: 168, height: 168, borderRadius: 168, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "radial-gradient(circle at 35% 30%, #ef4444 0%, #b91c1c 70%)", border: "6px solid #facc15", boxShadow: "0 16px 34px rgba(0,0,0,.4)", color: "white", transform: "rotate(-10deg)" }}>
              <div style={{ display: "flex", fontSize: 54, fontWeight: 800, lineHeight: 1, color: "#fde047" }}>50%</div>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 800, lineHeight: 1.05 }}>OFF</div>
              <div style={{ display: "flex", fontSize: 15, fontWeight: 700, marginTop: 4 }}>ALL COURSES</div>
            </div>
          )}
          {/* Proof badges */}
          <div style={{ position: "absolute", left: -46, bottom: 46, display: "flex", alignItems: "center", gap: 12, padding: "12px 18px", borderRadius: 18, background: "white", boxShadow: "0 14px 30px rgba(0,0,0,.25)" }}>
            <div style={{ display: "flex", width: 46, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", background: "#fde7f0" }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={PINK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z" />
              </svg>
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: "#140a1f" }}>900+</div>
              <div style={{ display: "flex", fontSize: 16, fontWeight: 700, color: "#6b5b75" }}>Students placed</div>
            </div>
          </div>
          <div style={{ position: "absolute", right: -22, top: xmas ? 70 : 30, display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 16, background: "white", boxShadow: "0 14px 30px rgba(0,0,0,.25)" }}>
            <Star size={26} color="#f59e0b" />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: "#140a1f" }}>4.9/5</div>
              <div style={{ display: "flex", fontSize: 14, fontWeight: 700, color: "#6b5b75" }}>1000+ learners</div>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts,
      headers: { "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable" },
    },
  );
}
