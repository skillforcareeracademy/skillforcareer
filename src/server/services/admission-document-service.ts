import "server-only";
import { prisma } from "@/lib/prisma";
import { toCsv } from "@/lib/csv";
import { getStudentProfile } from "./student-profile-service";
import { getStudentDetail } from "./student-detail-service";
import { getBranding } from "./branding-service";

/**
 * Everything on a student's printable admission record — "Download admission
 * details button … student dashboard and admin me har student ka". It is the
 * learner's own profile plus the admission-form details they (or the office)
 * filled in, gathered into one object a print view lays out and the browser
 * saves as a PDF — no server-side PDF engine, the same way the report card prints.
 */

export interface AdmissionDocument {
  academyName: string;
  logoUrl: string | null;
  generatedOn: string;
  student: {
    name: string;
    email: string;
    phone: string | null;
    whatsapp: string | null;
    alternatePhone: string | null;
    gender: string | null;
    fatherName: string | null;
    guardianPhone: string | null;
    address: string | null;
    idProof: string | null;
    highestQualification: string | null;
    specialization: string | null;
    collegeName: string | null;
    passingYear: number | null;
    jobStatus: string | null;
    submitted: boolean;
  };
  enrollments: {
    courseTitle: string;
    batchName: string | null;
    status: string;
    enrolledAt: string;
  }[];
}

export async function getAdmissionDocument(userId: string): Promise<AdmissionDocument> {
  const [profile, detailView, branding] = await Promise.all([
    getStudentProfile(userId),
    getStudentDetail(userId),
    getBranding(),
  ]);
  const d = detailView.detail;

  const addressParts = [
    d?.addressLine,
    d?.city,
    d?.state,
    d?.pincode,
    d?.country,
  ].filter((x): x is string => Boolean(x && x.trim()));

  const idProof =
    d?.idProofType && d?.idProofNumber
      ? `${d.idProofType}: ${d.idProofNumber}`
      : d?.aadhaarNumber
        ? `Aadhaar: ${d.aadhaarNumber}`
        : null;

  return {
    academyName: branding.siteName || "Skill For Career",
    logoUrl: branding.logoUrl ?? null,
    generatedOn: new Date().toISOString(),
    student: {
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
      whatsapp: d?.whatsapp ?? null,
      alternatePhone: d?.alternatePhone ?? null,
      gender: d?.gender ?? null,
      fatherName: d?.fatherName ?? null,
      guardianPhone: d?.guardianPhone ?? null,
      address: addressParts.length ? addressParts.join(", ") : null,
      idProof,
      highestQualification: d?.highestQualification ?? null,
      specialization: d?.specialization ?? null,
      collegeName: d?.collegeName ?? null,
      passingYear: d?.passingYear ?? null,
      jobStatus: d?.jobStatus ?? null,
      submitted: detailView.submitted,
    },
    enrollments: profile.enrollments.map((e) => ({
      courseTitle: e.courseTitle,
      batchName: e.batch?.name ?? null,
      status: e.status,
      enrolledAt: e.enrolledAt,
    })),
  };
}

// ── Bulk, for the office ──────────────────────────────────────────────────────

const ADMISSION_STATUS = (d: {
  submittedAt: Date | null;
  admissionConfirmedAt: Date | null;
  admissionRejectedAt: Date | null;
} | null): string => {
  if (!d?.submittedAt) return "Draft";
  if (d.admissionConfirmedAt) return "Confirmed";
  if (d.admissionRejectedAt) return "Sent back";
  return "Awaiting review";
};

/**
 * One batched read of every student's admission data — used both for the "all
 * students" CSV and the print-all page, so neither fans out into a query per
 * learner (which across the region would be minutes, not seconds).
 */
async function fetchAdmissions(limit: number) {
  return prisma.user.findMany({
    where: { role: { slug: "STUDENT" } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      detail: true,
      enrollments: {
        select: {
          status: true,
          enrolledAt: true,
          course: { select: { title: true } },
          batch: { select: { name: true } },
        },
      },
    },
  });
}

/** All students' admission records, for the combined print-to-PDF page. */
export async function listAllAdmissions(limit = 500): Promise<AdmissionDocument[]> {
  const [rows, branding] = await Promise.all([fetchAdmissions(limit), getBranding()]);
  const now = new Date().toISOString();
  return rows.map((u) => {
    const d = u.detail;
    const address = [d?.addressLine, d?.city, d?.state, d?.pincode, d?.country]
      .filter((x): x is string => Boolean(x && x.trim()))
      .join(", ");
    return {
      academyName: branding.siteName || "Skill For Career",
      logoUrl: branding.logoUrl ?? null,
      generatedOn: now,
      student: {
        name: u.name,
        email: u.email,
        phone: u.phone,
        whatsapp: d?.whatsapp ?? null,
        alternatePhone: d?.alternatePhone ?? null,
        gender: d?.gender ?? null,
        fatherName: d?.fatherName ?? null,
        guardianPhone: d?.guardianPhone ?? null,
        address: address || null,
        idProof:
          d?.idProofType && d?.idProofNumber
            ? `${d.idProofType}: ${d.idProofNumber}`
            : d?.aadhaarNumber
              ? `Aadhaar: ${d.aadhaarNumber}`
              : null,
        highestQualification: d?.highestQualification ?? null,
        specialization: d?.specialization ?? null,
        collegeName: d?.collegeName ?? null,
        passingYear: d?.passingYear ?? null,
        jobStatus: d?.jobStatus ?? null,
        submitted: Boolean(d?.submittedAt),
      },
      enrollments: u.enrollments.map((e) => ({
        courseTitle: e.course.title,
        batchName: e.batch?.name ?? null,
        status: e.status,
        enrolledAt: e.enrolledAt.toISOString(),
      })),
    };
  });
}

/** Every student's admission details as one spreadsheet. */
export async function admissionsCsv(limit = 20000): Promise<string> {
  const rows = await fetchAdmissions(limit);
  return toCsv(
    [
      "Name", "Email", "Mobile", "WhatsApp", "Gender", "Father/Guardian",
      "Address", "ID proof", "Qualification", "College", "Passing year",
      "Current status", "Courses", "Batches", "Admission status", "Submitted on",
    ],
    rows.map((u) => {
      const d = u.detail;
      return [
        u.name,
        u.email,
        u.phone ?? "",
        d?.whatsapp ?? "",
        d?.gender ?? "",
        d?.fatherName ?? "",
        [d?.addressLine, d?.city, d?.state, d?.pincode].filter(Boolean).join(", "),
        d?.idProofType && d?.idProofNumber ? `${d.idProofType}: ${d.idProofNumber}` : d?.aadhaarNumber ?? "",
        d?.highestQualification ?? "",
        d?.collegeName ?? "",
        d?.passingYear ?? "",
        d?.jobStatus ?? "",
        u.enrollments.map((e) => e.course.title).join("; "),
        u.enrollments.map((e) => e.batch?.name).filter(Boolean).join("; "),
        ADMISSION_STATUS(d),
        d?.submittedAt ? d.submittedAt.toISOString().slice(0, 10) : "",
      ];
    }),
  );
}
