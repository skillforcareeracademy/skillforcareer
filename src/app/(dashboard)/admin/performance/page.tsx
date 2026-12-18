import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require";
import { ROLES } from "@/config/roles";
import {
  getStudentPerformance,
  getBatchPerformance,
  getInstructorPerformance,
  getSalesPerformance,
} from "@/server/services/analytics-service";
import { PerformanceView } from "@/components/admin/performance/performance-view";

export const metadata: Metadata = { title: "Performance" };
export const dynamic = "force-dynamic";

export default async function AdminPerformancePage() {
  await requireRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const [students, batches, instructors, sales] = await Promise.all([
    getStudentPerformance(),
    getBatchPerformance(),
    getInstructorPerformance(),
    getSalesPerformance(),
  ]);
  return (
    <PerformanceView
      students={students}
      batches={batches}
      instructors={instructors}
      sales={sales}
    />
  );
}
