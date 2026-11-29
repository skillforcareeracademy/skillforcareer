/**
 * Creates the `AiBlogConfig` table (idempotent).
 *
 *   npx tsx --env-file=.env scripts/add-ai-blog-config-table.ts
 *
 * Raw DDL rather than `db push`, for the same reason as the other recent tables:
 * `db push` is unreliable against this TiDB. Safe to re-run.
 */
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { getMariaDbConfig } from "../src/lib/db-config";

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(
    getMariaDbConfig() as ConstructorParameters<typeof PrismaMariaDb>[0],
  ),
});

async function main() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS \`AiBlogConfig\` (
      \`id\`           VARCHAR(191) NOT NULL,
      \`active\`       TINYINT(1)   NOT NULL DEFAULT 0,
      \`businessType\` VARCHAR(255) NOT NULL DEFAULT '',
      \`topics\`       JSON         NULL,
      \`keywords\`     JSON         NULL,
      \`locations\`    JSON         NULL,
      \`wordLimit\`    INT          NOT NULL DEFAULT 800,
      \`postsPerDay\`  INT          NOT NULL DEFAULT 1,
      \`autoPublish\`  TINYINT(1)   NOT NULL DEFAULT 1,
      \`language\`     VARCHAR(40)  NOT NULL DEFAULT 'English',
      \`categoryId\`   VARCHAR(191) NULL,
      \`authorId\`     VARCHAR(191) NULL,
      \`nextIndex\`    INT          NOT NULL DEFAULT 0,
      \`lastRunAt\`    DATETIME(3)  NULL,
      \`lastRunCount\` INT          NOT NULL DEFAULT 0,
      \`createdById\`  VARCHAR(191) NULL,
      \`createdAt\`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updatedAt\`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`)
    )
  `);
  console.log("AiBlogConfig table ready.");
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
