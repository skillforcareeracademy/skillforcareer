/**
 * The revenue-visibility permission: `revenue:view`, granted to Super Admin and
 * Admin so nothing changes on day one. A super admin can then take it off a
 * particular admin (Roles → that user, or the role) to hide the money figures —
 * "admin panel me revenue nhi dikhe … super admin revenue ko hide kr sake."
 *
 *   npx tsx --env-file=.env scripts/seed-revenue-permission.ts
 *
 * Idempotent — safe to run again. Deploy the code first (the dashboard/analytics
 * read this permission), then run this.
 */
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { getMariaDbConfig } from "../src/lib/db-config";
import { PERMISSIONS, ROLES } from "../src/config/roles";

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb(getMariaDbConfig() as ConstructorParameters<typeof PrismaMariaDb>[0]),
});

async function main() {
  const key = PERMISSIONS.VIEW_REVENUE;
  const permission =
    (await prisma.permission.findUnique({ where: { key } })) ??
    (await prisma.permission.create({
      data: {
        key,
        group: "Platform administration",
        description: "See revenue totals and the revenue chart on the dashboard and analytics",
      },
    }));

  const roles = await prisma.role.findMany({
    where: { slug: { in: [ROLES.SUPER_ADMIN, ROLES.ADMIN] } },
    select: { id: true, slug: true },
  });
  for (const role of roles) {
    const has = await prisma.rolePermission.findUnique({
      where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
      select: { roleId: true },
    });
    if (!has) {
      await prisma.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
    }
    console.log(`granted ${key} -> ${role.slug}`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
