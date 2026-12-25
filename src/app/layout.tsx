import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import { AppProviders } from "@/components/providers";
import { getBranding } from "@/server/services/branding-service";
import { getTracking } from "@/server/services/tracking-service";
import { getSettings } from "@/server/services/settings-service";
import {
  SiteTracking,
  SiteTrackingNoScript,
} from "@/components/shared/site-tracking";
import { SiteMetaPixel } from "@/components/shared/site-meta-pixel";
import { getPublicMetaPixelId } from "@/server/services/ad-config-service";
import { siteConfig } from "@/config/site";
import { DEFAULT_DESCRIPTION, shareCard } from "@/lib/share-card";
import "./globals.css";

// `--font-sans` is what globals.css / Tailwind's font-sans resolves to.
const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const [{ faviconUrl }, { googleSiteVerification }, { settings }] =
    await Promise.all([getBranding(), getTracking(), getSettings()]);

  // The office's own SEO, set under Settings → "need to change keywords". Blank
  // fields fall back to the built-in defaults so the site is never bare.
  const keywords = settings.metaKeywords?.trim()
    ? settings.metaKeywords.split(",").map((k) => k.trim()).filter(Boolean)
    : [...siteConfig.keywords];
  // The old built-in line was saved into settings as-is; treat it as "not set".
  const savedDescription = settings.metaDescription?.trim();
  const description =
    savedDescription && savedDescription !== siteConfig.description ? savedDescription : DEFAULT_DESCRIPTION;
  const title = `${settings.siteName} — ${settings.tagline}`;

  // The card a shared link shows: festive at Christmas / New Year, regular otherwise.
  const card = shareCard(settings.siteName);
  const images = [{ url: card.image, width: 1200, height: 630, alt: card.imageAlt, type: "image/jpeg" }];

  return {
    ...baseMetadata,
    title: { default: title, template: `%s · ${settings.siteName}` },
    description,
    keywords,
    applicationName: settings.siteName,
    // No og:url here: every page would inherit the home page's address, and
    // Facebook/WhatsApp then preview the home page for any shared link. The
    // home page sets its own; elsewhere the crawler uses the link it was given.
    openGraph: {
      type: "website",
      locale: siteConfig.locale,
      siteName: settings.siteName,
      title: card.title,
      description: card.description,
      images,
    },
    twitter: { card: "summary_large_image", title: card.title, description: card.description, images },
    icons: { icon: faviconUrl, apple: faviconUrl },
    // Search Console proves ownership by reading this tag off the site. Only
    // emitted once a code is saved, so an unconnected site stays clean.
    ...(googleSiteVerification
      ? { verification: { google: googleSiteVerification } }
      : {}),
  };
}

const baseMetadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: [...siteConfig.keywords],
  authors: [{ name: siteConfig.name }],
  openGraph: {
    type: "website",
    locale: siteConfig.locale,
    url: siteConfig.url,
    siteName: siteConfig.name,
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
  },
  twitter: {
    card: "summary_large_image",
    title: siteConfig.name,
    description: siteConfig.description,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: siteConfig.themeColor.light },
    { media: "(prefers-color-scheme: dark)", color: siteConfig.themeColor.dark },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [branding, tracking, metaPixelId] = await Promise.all([
    getBranding(),
    getTracking(),
    getPublicMetaPixelId(),
  ]);

  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="bg-background text-foreground flex min-h-full flex-col">
        <SiteTrackingNoScript tracking={tracking} />
        <AppProviders branding={branding}>{children}</AppProviders>
        <SiteTracking tracking={tracking} />
        <SiteMetaPixel pixelId={metaPixelId} />
      </body>
    </html>
  );
}
