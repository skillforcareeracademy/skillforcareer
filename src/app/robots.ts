import type { MetadataRoute } from "next";
import { siteConfig } from "@/config/site";

/**
 * What a crawler may look at.
 *
 * robots.txt is itself public, so it must not enumerate the private paths it
 * is meant to protect — spelling out /admin, /instructor, /student, /pay and
 * the like only hands an attacker (or a scanner like Nikto) a map of the
 * surface. Those areas are already closed to crawlers regardless: every panel
 * answers 307, every API 401, and the token-bearing URLs (a class room, a
 * payment link) are unguessable and sent to one person. So the file no longer
 * names them; it only keeps crawlers out of /api and points at the sitemap.
 * To stop the gated pages being indexed at all, deny them with an
 * `X-Robots-Tag: noindex` response header on those routes, not by listing
 * them here.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/"],
    },
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
