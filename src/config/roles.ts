/**
 * Role-Based Access Control (RBAC) catalog.
 *
 * The build plan requires roles to be a full CRUD entity ("All Roles Custom"),
 * so at runtime a user's permissions come from the database (Role ⇄ Permission
 * join, Step 2). This file is the canonical *default* catalog: the source of
 * truth for seeding those tables and for compile-time typing of permission
 * checks. Custom roles created by admins layer on top of these.
 */

export const ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  INSTRUCTOR: "INSTRUCTOR",
  STUDENT: "STUDENT",
  /** Counsellors working the lead sheet — the Leads section and nothing else. */
  SALES_AGENT: "SALES_AGENT",
  /**
   * Runs one company's training inside the academy's platform.
   *
   * Holds much of what an Admin holds, but every query it makes is narrowed to
   * its own company, and the academy itself is invisible to it: "they can not
   * manage anything about super admin and also they can not see super admin
   * exists… they can only manage their own company."
   */
  COMPANY_ADMIN: "COMPANY_ADMIN",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  INSTRUCTOR: "Instructor",
  STUDENT: "Student",
  SALES_AGENT: "Sales Agent",
  COMPANY_ADMIN: "Company Admin",
};

/**
 * Permission catalog as `resource:action`. Grouping keeps the list auditable;
 * the union type gives autocomplete + compile-time safety at every call site.
 */
export const PERMISSIONS = {
  // Platform administration
  MANAGE_USERS: "users:manage",
  MANAGE_ROLES: "roles:manage",
  VIEW_ANALYTICS: "analytics:view",
  /**
   * Seeing the money figures — revenue totals and the revenue chart on the
   * dashboard and analytics. Split from VIEW_ANALYTICS so a super admin can let
   * an admin run the panel yet keep the revenue to themselves: "admin panel me
   * revenue nhi dikhe … super admin revenue ko hide kr sake."
   */
  VIEW_REVENUE: "revenue:view",
  MANAGE_PAYMENTS: "payments:manage",
  MANAGE_SETTINGS: "settings:manage",
  MANAGE_HOMEPAGE: "homepage:manage",
  VIEW_REPORTS: "reports:view",
  MANAGE_LEADS: "leads:manage",
  /**
   * Connecting the Facebook/Google ad accounts and reading the Ads dashboard.
   * Kept apart from MANAGE_LEADS on purpose: a sales agent works the leads an ad
   * brings in, but only an admin sets up (and sees the secrets behind) the
   * connection itself.
   */
  MANAGE_ADS: "ads:manage",
  /**
   * Scoped lead & payment access for a sales agent — their OWN records only,
   * kept apart from the all-access "manage" perms. "Permissions leads and
   * payment se related zyada honi chahiye. For sales agent … view leads, edit
   * leads, edit payments, view payments, only her own." A lead is "own" when it
   * is assigned to the person; a payment is "own" when it sits on such a lead.
   */
  VIEW_OWN_LEADS: "leads:view:own",
  EDIT_OWN_LEADS: "leads:edit:own",
  VIEW_OWN_PAYMENTS: "payments:view:own",
  EDIT_OWN_PAYMENTS: "payments:edit:own",
  /**
   * Writing the academy's curriculums. Admins hold it by default; an admin can
   * grant it to instructors from Roles — the academy's "admin and instructor
   * (if admin allows)".
   */
  MANAGE_CURRICULUM: "curriculum:manage",
  MANAGE_PLACEMENTS: "placements:manage",
  /**
   * Sending an announcement to a chosen audience. Instructors hold it too — the
   * academy asked for it "from admin panel and instructor panel" — but the
   * service narrows an instructor to their own batches, courses and learners.
   */
  SEND_BROADCAST: "broadcasts:send",

  // Catalog
  MANAGE_CATEGORIES: "categories:manage",
  CREATE_COURSE: "courses:create",
  UPDATE_ANY_COURSE: "courses:update:any",
  UPDATE_OWN_COURSE: "courses:update:own",
  DELETE_ANY_COURSE: "courses:delete:any",
  PUBLISH_COURSE: "courses:publish",
  VIEW_COURSE: "courses:view",

  // Batches & live classes
  MANAGE_BATCHES: "batches:manage",
  HOST_LIVE_CLASS: "live:host",
  JOIN_LIVE_CLASS: "live:join",

  // Learning
  ENROLL_COURSE: "enrollments:create",
  SUBMIT_ASSIGNMENT: "assignments:submit",
  GRADE_ASSIGNMENT: "assignments:grade",
  TAKE_QUIZ: "quiz:take",
  MANAGE_QUIZ: "quiz:manage",
  /**
   * The study material module — uploading the reading, grouping it, and seeing
   * who has read what. Instructors hold it, limited to their own courses and
   * batches by the service itself.
   */
  MANAGE_MATERIAL: "material:manage",
  ISSUE_CERTIFICATE: "certificates:issue",
  VIEW_OWN_CERTIFICATE: "certificates:view:own",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const P = PERMISSIONS;

/** Default permission grants per built-in role (seed data for Step 2). */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  SUPER_ADMIN: Object.values(P), // full access
  ADMIN: [
    P.MANAGE_USERS,
    P.VIEW_ANALYTICS,
    P.VIEW_REVENUE,
    P.MANAGE_PAYMENTS,
    P.MANAGE_HOMEPAGE,
    P.VIEW_REPORTS,
    P.MANAGE_LEADS,
    P.MANAGE_ADS,
    P.MANAGE_PLACEMENTS,
    P.SEND_BROADCAST,
    P.MANAGE_CURRICULUM,
    P.MANAGE_CATEGORIES,
    P.CREATE_COURSE,
    P.UPDATE_ANY_COURSE,
    P.DELETE_ANY_COURSE,
    P.PUBLISH_COURSE,
    P.VIEW_COURSE,
    P.MANAGE_BATCHES,
    P.HOST_LIVE_CLASS,
    P.MANAGE_QUIZ,
    P.MANAGE_MATERIAL,
    P.GRADE_ASSIGNMENT,
    P.ISSUE_CERTIFICATE,
  ],
  INSTRUCTOR: [
    P.CREATE_COURSE,
    P.UPDATE_OWN_COURSE,
    P.PUBLISH_COURSE,
    P.VIEW_COURSE,
    P.MANAGE_BATCHES,
    P.HOST_LIVE_CLASS,
    P.MANAGE_QUIZ,
    P.MANAGE_MATERIAL,
    P.GRADE_ASSIGNMENT,
    P.ISSUE_CERTIFICATE,
    P.VIEW_ANALYTICS,
    P.SEND_BROADCAST,
  ],
  STUDENT: [
    P.VIEW_COURSE,
    P.ENROLL_COURSE,
    P.JOIN_LIVE_CLASS,
    P.SUBMIT_ASSIGNMENT,
    P.TAKE_QUIZ,
    P.VIEW_OWN_CERTIFICATE,
  ],
  // A sales agent works their OWN leads and the payments on them — not the
  // whole academy's. (Admins keep the all-access leads:manage / payments:manage.)
  SALES_AGENT: [
    P.VIEW_OWN_LEADS,
    P.EDIT_OWN_LEADS,
    P.VIEW_OWN_PAYMENTS,
    P.EDIT_OWN_PAYMENTS,
    P.VIEW_COURSE,
  ],
  /**
   * An Admin's grants minus the academy's own: no settings, no homepage, no
   * roles. Everything it does hold is narrowed to its own company by
   * `companyScope`, not by the permission itself.
   */
  COMPANY_ADMIN: [
    P.MANAGE_USERS,
    P.VIEW_ANALYTICS,
    P.MANAGE_PAYMENTS,
    P.VIEW_REPORTS,
    P.MANAGE_LEADS,
    P.SEND_BROADCAST,
    P.MANAGE_CURRICULUM,
    P.CREATE_COURSE,
    P.UPDATE_ANY_COURSE,
    P.PUBLISH_COURSE,
    P.VIEW_COURSE,
    P.MANAGE_BATCHES,
    P.HOST_LIVE_CLASS,
    P.MANAGE_QUIZ,
    P.MANAGE_MATERIAL,
    P.GRADE_ASSIGNMENT,
    P.ISSUE_CERTIFICATE,
  ],
};

/** Which dashboard home a role lands on after login. */
export const ROLE_HOME: Record<Role, string> = {
  SUPER_ADMIN: "/admin",
  ADMIN: "/admin",
  INSTRUCTOR: "/instructor",
  STUDENT: "/student",
  SALES_AGENT: "/admin/leads",
  COMPANY_ADMIN: "/admin",
};
