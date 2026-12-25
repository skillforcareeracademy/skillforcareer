import { Fragment, type ReactNode } from "react";
import type { Metadata } from "next";
import { siteConfig } from "@/config/site";
import { shareCard } from "@/lib/share-card";
import { getSettings } from "@/server/services/settings-service";
import { isMobileApp } from "@/lib/app-detect";
import { Hero } from "@/components/marketing/hero";
import { StatsBand } from "@/components/marketing/stats-band";
import { CategoriesSection } from "@/components/marketing/categories-section";
import { ProgramsSection } from "@/components/marketing/programs-section";
import { WhyUs } from "@/components/marketing/why-us";
import { ProcessSection } from "@/components/marketing/process-section";
import { PlacedStudents } from "@/components/marketing/placed-students";
import { Testimonials } from "@/components/marketing/testimonials";
import { CertificateShowcase } from "@/components/marketing/certificate-showcase";
import { PlacementStories } from "@/components/marketing/placement-stories";
import { LearnerVideos } from "@/components/marketing/learner-videos";
import { FaqSection } from "@/components/marketing/faq-section";
import { EnquiryForm } from "@/components/marketing/enquiry-form";
import { ArticlesSection } from "@/components/marketing/articles-section";
import { PartnersSection } from "@/components/marketing/partners-section";
import { AppPromo } from "@/components/marketing/app-promo";
import { isGlobalSection } from "@/lib/validations/homepage";
import {
  getHomeSections,
  type HomeSection,
} from "@/server/services/homepage-service";

/**
 * The landing page is assembled from `HomeSection` rows rather than a fixed
 * list of components: Admin → Homepage decides which bands appear, in what
 * order, and what every word inside them says.
 */
function renderSection(section: HomeSection): ReactNode {
  switch (section.key) {
    case "hero":
      return <Hero data={section.data} />;
    case "stats":
      return <StatsBand data={section.data} />;
    case "categories":
      return <CategoriesSection data={section.data} />;
    case "programs":
      return <ProgramsSection data={section.data} />;
    case "whyUs":
      return <WhyUs data={section.data} />;
    case "process":
      return (
        <ProcessSection data={section.data} className="bg-muted/30 border-y" />
      );
    case "placedStudents":
      return <PlacedStudents data={section.data} />;
    case "testimonials":
      return <Testimonials data={section.data} />;
    case "certificate":
      return <CertificateShowcase data={section.data} />;
    case "placementStories":
      return <PlacementStories data={section.data} />;
    case "learnerVideos":
      return <LearnerVideos data={section.data} />;
    case "faq":
      return <FaqSection data={section.data} />;
    case "articles":
      return <ArticlesSection data={section.data} />;
    case "partners":
      return <PartnersSection data={section.data} />;
    case "appPromo":
      return <AppPromo data={section.data} />;
    case "enquiry":
      return <EnquiryForm data={section.data} />;
    // The closing banner is drawn by the marketing layout, on every page, and
    // the course-page ads belong to the course page — both are edited here but
    // neither is a band of the homepage.
    case "cta":
    case "coursePromos":
      return null;
  }
}

/** The home page's own share card, with its canonical address. */
export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getSettings();
  const card = shareCard(settings.siteName);
  const images = [{ url: card.image, width: 1200, height: 630, alt: card.imageAlt, type: "image/jpeg" }];
  return {
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      url: siteConfig.url,
      locale: siteConfig.locale,
      siteName: settings.siteName,
      title: card.title,
      description: card.description,
      images,
    },
    twitter: { card: "summary_large_image", title: card.title, description: card.description, images },
  };
}

export default async function HomePage() {
  const [sections, inApp] = await Promise.all([getHomeSections(), isMobileApp()]);

  return (
    <>
      {sections
        .filter((section) => section.enabled && !isGlobalSection(section.key))
        // The "get the app" band is pointless inside the app itself.
        .filter((section) => !(inApp && section.key === "appPromo"))
        .map((section) => (
          <Fragment key={section.key}>{renderSection(section)}</Fragment>
        ))}
    </>
  );
}
