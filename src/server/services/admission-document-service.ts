import "server-only";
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
