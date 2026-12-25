/**
 * Put Jiya Ratra's AAPC result poster first in Admin → Homepage → Placement stories.
 *
 *   npx tsx --env-file=.env scripts/add-aapc-result-story.ts
 *
 * Idempotent: does nothing if the story is already there. When no row is stored
 * the section's defaults are used, which already include it.
 */
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { getMariaDbConfig } from "../src/lib/db-config";

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(getMariaDbConfig() as ConstructorParameters<typeof PrismaMariaDb>[0]),
});

const STORY = {
  name: "Jiya Ratra",
  company: "",
  quote:
    "Cleared the AAPC (CPC) exam in her 1st attempt after our Medical Coding Course with CPC Exam Guidance & Job Training.",
  photo: "/images/results/jiya-ratra-aapc-cpc-result-560.jpg",
  tag: "AAPC Cleared",
};

async function main() {
  const row = await prisma.homeSection.findFirst({ where: { key: "placementStories" } });
  if (!row) {
    console.log("No placementStories row stored — defaults (with the story) are in use.");
    return;
  }
  const data = (row.data ?? {}) as { items?: { name?: string; photo?: string }[] } & Record<string, unknown>;
  const items = Array.isArray(data.items) ? data.items : [];
  if (items.some((i) => i.photo === STORY.photo)) {
    console.log("Already there.");
    return;
  }
  await prisma.homeSection.update({
    where: { key: "placementStories" },
    data: { data: { ...data, items: [STORY, ...items] } as Prisma.InputJsonValue },
  });
  console.log(`Added; ${items.length + 1} stories now. Enabled: ${row.enabled}`);
}

main().finally(() => prisma.$disconnect());
