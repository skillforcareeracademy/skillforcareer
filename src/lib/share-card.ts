import { currentSeason, newYearNumber, type Season } from "@/lib/season";

/**
 * What a shared link to the site shows in WhatsApp, Facebook, LinkedIn and X:
 * a festive card around Christmas and New Year, the regular one the rest of the
 * year. The picture's address names its theme, so chat apps that cache previews
 * by URL pick up the new card the day the season changes.
 */
export type ShareTheme = "christmas" | "newyear" | "default";

export type ShareCard = {
  theme: ShareTheme;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
};

const COURSES = "Medical Coding, Digital Marketing, Full-Stack Web Development, Data Analysis & Spoken English";

/** The client's Christmas offer (strip above the header + Christmas share card). */
export const CHRISTMAS_OFFER = {
  headline: "Santa's Got a Special Gift for You!",
  deal: "50% OFF",
  terms: "on all courses. Limited time offer!",
  ctaLabel: "Grab the offer",
};

/** The same 50% OFF offer, carried on through the New Year ("Christmas & New Year Special Offer"). */
export const NEWYEAR_OFFER = {
  headline: "New Year Special Offer!",
  deal: "50% OFF",
  terms: "on all courses. Limited time offer!",
  ctaLabel: "Grab the offer",
};

/** The offer shown in the strip for a season, or null outside the festive season. */
export function seasonOffer(season: Season) {
  return season === "christmas" ? CHRISTMAS_OFFER : season === "newyear" ? NEWYEAR_OFFER : null;
}

/** The everyday description: search results, and the share card outside festive seasons. */
export const DEFAULT_DESCRIPTION =
  "Job-ready courses in Medical Coding, Digital Marketing, Full-Stack Development, Data Analysis & Spoken English — live & offline classes with placement support.";

export function shareCard(siteName = "Skill For Career Academy"): ShareCard {
  const season = currentSeason();
  if (season === "christmas") {
    const year = newYearNumber() - 1;
    return {
      theme: "christmas",
      title: `🎅 Santa's Got a Special Gift for You! 50% OFF on All Courses | ${siteName}`,
      description: `Merry Christmas! 🎁 50% OFF on all courses at ${siteName} — ${COURSES}. Live, offline & recorded classes with placement support. Limited time offer!`,
      image: `/share-image/christmas-${year}-offer`,
      imageAlt: `Merry Christmas from ${siteName} — 50% OFF on all courses, limited time offer`,
    };
  }
  if (season === "newyear") {
    const year = newYearNumber();
    return {
      theme: "newyear",
      title: `✨ New Year Special Offer: 50% OFF on All Courses | ${siteName}`,
      description: `Happy New Year ${year}! 50% OFF on all courses at ${siteName} — ${COURSES}. Live, offline & recorded classes with placement support. Limited time offer!`,
      image: `/share-image/newyear-${year}-offer`,
      imageAlt: `Happy New Year ${year} from ${siteName} — 50% OFF on all courses, limited time offer`,
    };
  }
  return {
    theme: "default",
    title: `${siteName} — Apke Paas Job Ki Nhi, Skill Ki Kami Hai`,
    description: DEFAULT_DESCRIPTION,
    image: "/share-image/default-v2",
    imageAlt: `${siteName} — Apke Paas Job Ki Nhi, Skill Ki Kami Hai`,
  };
}
