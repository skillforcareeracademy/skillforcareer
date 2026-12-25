import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The picture a shared skillforcareer.com link shows (1200×630).
 *
 *   /share-image/christmas-2026   Christmas card
 *   /share-image/newyear-2027     New Year card
 *   /share-image/default-v1       the rest of the year
 *
 * The theme lives in the address (see lib/share-card), so each card is its own
 * URL and can be cached for good; a new season means a new URL.
 */

const W = 1200;
const H = 630;
const PINK = "#e11d6b";
const COURSES = ["Medical Coding", "Digital Marketing", "Full-Stack Development", "Data Analysis", "Spoken English"];
const STATS: [string, string][] = [
  ["1000+", "Learners"],
  ["900+", "Placements"],
  ["4.9/5", "Rating"],
  ["100+", "Hiring partners"],
];

const file = (p: string) => readFile(join(process.cwd(), p)).catch(() => null);

function Snowflake({ size, opacity = 1 }: { size: number; opacity?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" style={{ opacity }}>
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
      <path d="M12 5l-2-2M12 5l2-2M12 19l-2 2M12 19l2 2M5.9 8.5l-2.7-.7M5.9 8.5l-.7-2.7M18.1 15.5l2.7.7M18.1 15.5l.7 2.7M5.9 15.5l-.7 2.7M5.9 15.5l-2.7.7M18.1 8.5l.7-2.7M18.1 8.5l2.7-.7" />
    </svg>
  );
}

function Tree() {
  return (
    <svg width="300" height="380" viewBox="0 0 300 380">
      <polygon points="150,20 162,52 196,52 168,72 178,104 150,84 122,104 132,72 104,52 138,52" fill="#facc15" />
      <polygon points="150,70 225,170 75,170" fill="#16a34a" />
      <polygon points="150,120 255,250 45,250" fill="#15803d" />
      <polygon points="150,180 285,330 15,330" fill="#166534" />
      <rect x="128" y="330" width="44" height="42" rx="4" fill="#78350f" />
      <path d="M95 160 Q150 185 205 160" stroke="#fde68a" strokeWidth="4" fill="none" />
      <path d="M72 238 Q150 270 228 238" stroke="#fde68a" strokeWidth="4" fill="none" />
      <path d="M45 315 Q150 352 255 315" stroke="#fde68a" strokeWidth="4" fill="none" />
      {[[120, 150, "#ef4444"], [180, 148, "#3b82f6"], [150, 205, "#facc15"], [100, 228, "#3b82f6"], [205, 226, "#ef4444"], [130, 290, "#facc15"], [70, 305, "#ef4444"], [190, 300, "#3b82f6"], [235, 306, "#facc15"]].map(([x, y, c], i) => (
        <circle key={i} cx={x as number} cy={y as number} r="9" fill={c as string} />
      ))}
    </svg>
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

const SNOW: [number, number, number, number][] = [
  [40, 40, 34, 0.9], [210, 120, 20, 0.6], [380, 30, 26, 0.75], [560, 90, 18, 0.5], [700, 26, 30, 0.8], [1150, 40, 24, 0.7],
  [1100, 560, 30, 0.6], [640, 560, 22, 0.55], [470, 590, 16, 0.5], [30, 520, 26, 0.65], [300, 470, 14, 0.45], [760, 470, 18, 0.5],
];

export async function GET(_req: Request, { params }: { params: Promise<{ theme: string }> }) {
  const { theme: raw } = await params;
  const theme = raw.startsWith("christmas") ? "christmas" : raw.startsWith("newyear") ? "newyear" : "default";
  const year = Number(raw.split("-")[1]) || new Date().getFullYear();

  const [logo, f500, f700, f800] = await Promise.all([
    file("public/images/brand/logo.png"),
    file("src/assets/og-fonts/Inter-500.ttf"),
    file("src/assets/og-fonts/Inter-700.ttf"),
    file("src/assets/og-fonts/Inter-800.ttf"),
  ]);
  const fonts = [
    f500 && { name: "Inter", data: f500, weight: 500 as const, style: "normal" as const },
    f700 && { name: "Inter", data: f700, weight: 700 as const, style: "normal" as const },
    f800 && { name: "Inter", data: f800, weight: 800 as const, style: "normal" as const },
  ].filter(Boolean) as { name: string; data: Buffer; weight: 500 | 700 | 800; style: "normal" }[];
  const logoSrc = logo ? `data:image/png;base64,${logo.toString("base64")}` : null;

  const Logo = ({ card }: { card: boolean }) =>
    logoSrc ? (
      <div style={{ display: "flex", alignSelf: "flex-start", padding: card ? "14px 22px" : 0, borderRadius: 20, background: card ? "white" : "transparent", boxShadow: card ? "0 10px 30px rgba(0,0,0,.25)" : "none" }}>
        <img src={logoSrc} width={card ? 230 : 264} height={card ? 63 : 72} alt="" />
      </div>
    ) : (
      <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: card ? "white" : PINK }}>Skill For Career</div>
    );

  const Chips = ({ dark }: { dark: boolean }) => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, maxWidth: 720 }}>
      {COURSES.map((c) => (
        <div key={c} style={{ display: "flex", padding: "8px 16px", borderRadius: 999, fontSize: 21, fontWeight: 500, color: dark ? "white" : "#3b0d2c", background: dark ? "rgba(255,255,255,.14)" : "white", border: dark ? "1px solid rgba(255,255,255,.3)" : "1px solid #f3c6da" }}>
          {c}
        </div>
      ))}
    </div>
  );

  const Url = ({ bg, color }: { bg: string; color: string }) => (
    <div style={{ display: "flex", padding: "10px 22px", borderRadius: 999, background: bg, color, fontSize: 24, fontWeight: 700 }}>www.skillforcareer.com</div>
  );

  let body: React.ReactElement;

  if (theme === "christmas" || theme === "newyear") {
    const xmas = theme === "christmas";
    body = (
      <div
        style={{
          width: W, height: H, display: "flex", position: "relative", padding: "52px 64px", fontFamily: "Inter", color: "white",
          background: xmas
            ? "linear-gradient(135deg, #0b1736 0%, #13285e 45%, #0e3b2e 100%)"
            : "linear-gradient(135deg, #0b1026 0%, #2a1a5e 50%, #4c1d95 100%)",
        }}
      >
        {SNOW.map(([x, y, s, o], i) => (
          <div key={i} style={{ position: "absolute", left: x, top: y, display: "flex" }}>
            <Snowflake size={s} opacity={o} />
          </div>
        ))}
        {!xmas && (
          <>
            <div style={{ position: "absolute", left: 860, top: 40, display: "flex" }}><Firework size={190} color="#facc15" /></div>
            <div style={{ position: "absolute", left: 1040, top: 210, display: "flex" }}><Firework size={120} color="#f472b6" /></div>
            <div style={{ position: "absolute", left: 900, top: 300, display: "flex" }}><Firework size={150} color="#60a5fa" /></div>
          </>
        )}
        {xmas && (
          <div style={{ position: "absolute", right: 54, bottom: 40, display: "flex" }}>
            <Tree />
          </div>
        )}
        {/* Snow drift along the bottom edge */}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 26, display: "flex", background: "linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,.35) 100%)" }} />

        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 760, height: "100%" }}>
          <Logo card />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 700, letterSpacing: 4, color: xmas ? "#fca5a5" : "#fde68a" }}>
              {xmas ? "SEASON'S GREETINGS" : `WELCOME ${year}`}
            </div>
            <div style={{ display: "flex", fontSize: xmas ? 84 : 70, fontWeight: 800, lineHeight: 1.02, whiteSpace: "nowrap", marginTop: 6, color: xmas ? "white" : "#fde68a" }}>
              {xmas ? "Merry Christmas" : `Happy New Year ${year}`}
            </div>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 700, marginTop: 14, color: "white" }}>
              {xmas ? "Gift yourself a new skill this Christmas" : "New year, new skill — start your career"}
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <Chips dark />
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <Url bg={xmas ? "#dc2626" : "#facc15"} color={xmas ? "white" : "#1e1b4b"} />
              <div style={{ display: "flex", fontSize: 22, fontWeight: 500, color: "rgba(255,255,255,.85)" }}>Apke Paas Job Ki Nhi, Skill Ki Kami Hai.</div>
            </div>
          </div>
        </div>
      </div>
    );
  } else {
    body = (
      <div
        style={{
          width: W, height: H, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "50px 64px", fontFamily: "Inter", color: "#0f0a1e",
          backgroundColor: "#fff7fb",
          backgroundImage: "radial-gradient(circle at 0% 0%, #ffd6e7 0%, rgba(255,214,231,0) 45%), radial-gradient(circle at 100% 20%, #e9d5ff 0%, rgba(233,213,255,0) 45%)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Logo card={false} />
          <div style={{ display: "flex", padding: "10px 20px", borderRadius: 999, background: "white", border: "1px solid #f3c6da", fontSize: 22, fontWeight: 700, color: PINK }}>
            Trusted by 1000+ learners
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 78, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 }}>Apke Paas JOB Ki Nhi,</div>
          <div style={{ display: "flex", fontSize: 78, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1 }}>
            <span style={{ color: PINK }}>SKILL</span>
            <span style={{ marginLeft: 22 }}>Ki Kami Hai.</span>
          </div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 500, marginTop: 16, color: "#4b3b55" }}>
            Job-ready courses · Live, offline & recorded classes · Placement support
          </div>
        </div>
        <Chips dark={false} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", gap: 34 }}>
            {STATS.map(([n, l]) => (
              <div key={l} style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", fontSize: 36, fontWeight: 800, color: PINK }}>{n}</div>
                <div style={{ display: "flex", fontSize: 19, fontWeight: 500, color: "#6b5b75" }}>{l}</div>
              </div>
            ))}
          </div>
          <Url bg={PINK} color="white" />
        </div>
      </div>
    );
  }

  return new ImageResponse(body, {
    width: W,
    height: H,
    fonts,
    headers: { "Cache-Control": "public, max-age=86400, s-maxage=31536000, immutable" },
  });
}
