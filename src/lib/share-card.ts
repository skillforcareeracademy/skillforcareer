import { currentSeason, newYearNumber } from "@/lib/season";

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

/** The everyday description: search results, and the share card outside festive seasons. */
export const DEFAULT_DESCRIPTION =
  "Job-ready courses in Medical Coding, Digital Marketing, Full-Stack Development, Data Analysis & Spoken English — live & offline classes with placement support.";

export function shareCard(siteName = "Skill For Career Academy"): ShareCard {
  const season = currentSeason();
  if (season === "christmas") {
    const year = newYearNumber() - 1;
    return {
      theme: "christmas",
      title: `🎄 Merry Christmas from ${siteName} — Gift Yourself a New Skill`,
      description: `This Christmas, gift yourself a job-ready skill: ${COURSES}. Live, offline & recorded classes with certificates and placement support.`,
      image: `/share-image/christmas-${year}`,
      imageAlt: `Merry Christmas from ${siteName} — gift yourself a new skill this Christmas`,
    };
  }
  if (season === "newyear") {
    const year = newYearNumber();
    return {
      theme: "newyear",
      title: `✨ Happy New Year ${year} from ${siteName} — New Year, New Skill`,
      description: `Start ${year} with a job-ready skill: ${COURSES}. Live, offline & recorded classes with certificates and placement support.`,
      image: `/share-image/newyear-${year}`,
      imageAlt: `Happy New Year ${year} from ${siteName} — new year, new skill`,
    };
  }
  return {
    theme: "default",
    title: `${siteName} — Apke Paas Job Ki Nhi, Skill Ki Kami Hai`,
    description: DEFAULT_DESCRIPTION,
    image: "/share-image/default-v1",
    imageAlt: `${siteName} — Apke Paas Job Ki Nhi, Skill Ki Kami Hai`,
  };
}
