import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import {
  readCoursePageDisplay,
  type CreateCourseInput,
  type UpdateCourseInput,
} from "@/lib/validations/course";
import { invalidateHeaderMenus } from "./header-menu-service";
import { invalidatePublicCategories } from "./category-service";
import { ensureCourseIdentity } from "./academy-ids-service";
import { copyTitle } from "@/lib/validations/import-mode";
import { clearMemo, readMemo, writeMemo } from "./memo";

const PUBLIC_COURSES_MEMO = "public-courses-default";
const PUBLIC_COURSES_TTL_MS = 300_000; // 5 min — the catalogue's default listing

/** Drop the cached default course listing (a course was edited, published or removed). */
export function invalidatePublicCourses(): void {
  clearMemo(PUBLIC_COURSES_MEMO);
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 130);
}

function isUnique(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002"
  );
}

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  const root = base || "course";
  let n = 1;
  let slug = root;
  let clash = await prisma.course.findUnique({
    where: { slug },
    select: { id: true },
  });
  while (clash && clash.id !== excludeId) {
    n += 1;
    slug = `${root}-${n}`;
    clash = await prisma.course.findUnique({
      where: { slug },
      select: { id: true },
    });
  }
  return slug;
}

function toStringArray(json: Prisma.JsonValue | null): string[] {
  return Array.isArray(json)
    ? (json.filter((v) => typeof v === "string") as string[])
    : [];
}

// ── Create / update / publish / delete ──────────────────────────────────────

export async function createCourse(
  input: CreateCourseInput,
  instructorId: string,
): Promise<string> {
  const slug = await uniqueSlug(slugify(input.title));
  const course = await prisma.course.create({
    data: {
      title: input.title,
      slug,
      categoryId: input.categoryId,
      instructorId,
      status: "DRAFT",
      pricingType: "PAID",
    },
    select: { id: true },
  });
  // Its number and abbreviation — the SFCMC001 every batch under it inherits.
  await ensureCourseIdentity(course.id);
  return course.id;
}

/**
 * A copy of a course, with its chapters and lessons.
 *
 * "Duplicate course ka option nhi hai abhi tak." What is being reused is the
 * work of building the syllabus — so the structure comes, and everything
 * earned against the original stays behind: no enrolments, no reviews, no
 * ratings, no discussions. The copy is a draft with its own slug and its own
 * number, because two courses sharing an identifier is how the wrong one ends
 * up on an invoice.
 */
export async function duplicateCourse(
  id: string,
  instructorId: string,
): Promise<string> {
  const source = await prisma.course.findUnique({
    where: { id },
    include: {
      chapters: {
        orderBy: { order: "asc" },
        include: { lessons: { orderBy: { order: "asc" } } },
      },
    },
  });
  if (!source) throw AppError.notFound("That course no longer exists.");

  const taken = await prisma.course.findMany({ select: { title: true } });
  const title = copyTitle(
    source.title,
    new Set(taken.map((c) => c.title.toLowerCase())),
  );

  const copy = await prisma.course.create({
    data: {
      title,
      slug: await uniqueSlug(slugify(title)),
      subtitle: source.subtitle,
      description: source.description,
      thumbnailUrl: source.thumbnailUrl,
      promoVideoUrl: source.promoVideoUrl,
      level: source.level,
      deliveryMode: source.deliveryMode,
      language: source.language,
      pricingType: source.pricingType,
      price: source.price,
      discountPrice: source.discountPrice,
      currency: source.currency,
      requirements: source.requirements ?? Prisma.DbNull,
      objectives: source.objectives ?? Prisma.DbNull,
      tags: source.tags ?? Prisma.DbNull,
      durationMinutes: source.durationMinutes,
      icon: source.icon,
      pageDisplay: source.pageDisplay ?? Prisma.DbNull,
      categoryId: source.categoryId,
      // The person making the copy owns it, not whoever wrote the original.
      instructorId,
      // Never live on arrival, and nothing it has not earned.
      status: "DRAFT",
      isFeatured: false,
      ratingAvg: 0,
      ratingCount: 0,
      enrollmentCount: 0,
    },
    select: { id: true },
  });

  // Chapters one at a time: each owns its lessons, and `createMany` cannot
  // write the two levels together.
  for (const chapter of source.chapters) {
    await prisma.chapter.create({
      data: {
        courseId: copy.id,
        title: chapter.title,
        description: chapter.description,
        order: chapter.order,
        lessons: {
          create: chapter.lessons.map((l) => ({
            title: l.title,
            type: l.type,
            order: l.order,
            isPreview: l.isPreview,
            durationSeconds: l.durationSeconds,
            content: l.content,
            releaseMode: l.releaseMode,
            releaseAt: l.releaseAt,
            dripDays: l.dripDays,
            viewLimit: l.viewLimit,
            downloadLimit: l.downloadLimit,
            downloadsEnabled: l.downloadsEnabled,
          })),
        },
      },
      select: { id: true },
    });
  }

  await ensureCourseIdentity(copy.id);
  return copy.id;
}

export async function updateCourse(
  id: string,
  input: UpdateCourseInput,
): Promise<void> {
  const data: Prisma.CourseUncheckedUpdateInput = {
    title: input.title,
    subtitle: input.subtitle || null,
    description: input.description || null,
    thumbnailUrl: input.thumbnailUrl || null,
    promoVideoUrl: input.promoVideoUrl || null,
    categoryId: input.categoryId,
    level: input.level,
    deliveryMode: input.deliveryMode,
    language: input.language,
    pricingType: input.pricingType,
    price: new Prisma.Decimal(input.pricingType === "FREE" ? 0 : input.price),
    discountPrice:
      input.discountPrice != null
        ? new Prisma.Decimal(input.discountPrice)
        : null,
    tags: input.tags ?? [],
    requirements: input.requirements ?? [],
    objectives: input.objectives ?? [],
    icon: input.icon || null,
  };
  // Who the page credits. "I can not change this, as an admin I should be able
  // to manage this" — so the editor may hand a course to another instructor,
  // which also moves it in that instructor's own workspace.
  if (input.instructorId) {
    const teacher = await prisma.user.findUnique({
      where: { id: input.instructorId },
      select: { id: true },
    });
    if (!teacher)
      throw AppError.badRequest("That instructor no longer exists.");
    data.instructorId = input.instructorId;
  }
  if (input.pageDisplay) {
    data.pageDisplay = input.pageDisplay;
  }
  if (input.slug) {
    data.slug = await uniqueSlug(slugify(input.slug), id);
  }
  try {
    await prisma.course.update({ where: { id }, data });
  } catch (e) {
    if (isUnique(e)) throw AppError.conflict("That slug is already in use.");
    throw e;
  }
  // Title, slug and category all show in the header's Courses dropdown.
  invalidateHeaderMenus();
  invalidatePublicCourses();
  invalidatePublicCategories();
}

export async function setCoursePublished(
  id: string,
  publish: boolean,
): Promise<void> {
  if (publish) {
    const lessons = await prisma.lesson.count({
      where: { chapter: { courseId: id } },
    });
    if (lessons === 0) {
      throw AppError.conflict("Add at least one lesson before publishing.");
    }
  }
  await prisma.course.update({
    where: { id },
    data: {
      status: publish ? "PUBLISHED" : "DRAFT",
      publishedAt: publish ? new Date() : null,
    },
  });
  // The header's Courses dropdown lists published courses only.
  invalidateHeaderMenus();
  invalidatePublicCourses();
  invalidatePublicCategories();
}

export async function deleteCourse(id: string): Promise<void> {
  const enrolled = await prisma.enrollment.count({ where: { courseId: id } });
  if (enrolled > 0) {
    throw AppError.conflict("This course has enrolments and can't be deleted.");
  }
  await prisma.course.delete({ where: { id } });
  invalidateHeaderMenus();
  invalidatePublicCourses();
  invalidatePublicCategories();
}

// ── Reads: editor ───────────────────────────────────────────────────────────

export async function getCourseForEdit(id: string) {
  const c = await prisma.course.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true } },
      chapters: {
        orderBy: { order: "asc" },
        include: {
          lessons: {
            orderBy: { order: "asc" },
            include: { video: true, attachments: true },
          },
        },
      },
    },
  });
  if (!c) return null;

  return {
    id: c.id,
    instructorId: c.instructorId,
    icon: c.icon,
    pageDisplay: readCoursePageDisplay(c.pageDisplay),
    title: c.title,
    subtitle: c.subtitle,
    slug: c.slug,
    description: c.description,
    thumbnailUrl: c.thumbnailUrl,
    promoVideoUrl: c.promoVideoUrl,
    categoryId: c.categoryId,
    level: c.level,
    deliveryMode: c.deliveryMode,
    language: c.language,
    pricingType: c.pricingType,
    price: c.price.toNumber(),
    discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
    status: c.status,
    // Shown beside each display switch so the editor can see what the live
    // figure currently is before deciding to hide it or stand something in.
    ratingAvg: c.ratingAvg,
    ratingCount: c.ratingCount,
    enrollmentCount: c.enrollmentCount,
    durationMinutes: c.durationMinutes,
    lessonCount: c.chapters.reduce((sum, ch) => sum + ch.lessons.length, 0),
    tags: toStringArray(c.tags),
    requirements: toStringArray(c.requirements),
    objectives: toStringArray(c.objectives),
    chapters: c.chapters.map((ch) => ({
      id: ch.id,
      title: ch.title,
      description: ch.description,
      order: ch.order,
      lessons: ch.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        type: l.type,
        order: l.order,
        isPreview: l.isPreview,
        durationSeconds: l.durationSeconds,
        content: l.content,
        videoUrl: l.video?.url ?? "",
        attachmentUrl: l.attachments[0]?.url ?? "",
      })),
    })),
  };
}

export type CourseEdit = NonNullable<
  Awaited<ReturnType<typeof getCourseForEdit>>
>;

// ── Reads: admin list ────────────────────────────────────────────────────────

export interface CourseListQuery {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  categoryId?: string;
  /** Scope to a single instructor's courses (for the instructor workspace). */
  instructorId?: string;
  /** Live, self-paced, hybrid or offline. */
  deliveryMode?: string;
  /** Created between these days, "YYYY-MM-DD" in academy time. */
  from?: string;
  to?: string;
}

export async function listCoursesAdmin(q: CourseListQuery) {
  const and: Prisma.CourseWhereInput[] = [];
  if (q.search) and.push({ title: { contains: q.search } });
  if (q.status)
    and.push({ status: q.status as Prisma.CourseWhereInput["status"] });
  if (q.categoryId) and.push({ categoryId: q.categoryId });
  if (q.instructorId) and.push({ instructorId: q.instructorId });
  if (q.deliveryMode) {
    and.push({
      deliveryMode: q.deliveryMode as Prisma.CourseWhereInput["deliveryMode"],
    });
  }
  if (q.from || q.to) {
    and.push({
      createdAt: {
        ...(q.from ? { gte: new Date(`${q.from}T00:00:00+05:30`) } : {}),
        ...(q.to
          ? {
              lt: new Date(
                new Date(`${q.to}T00:00:00+05:30`).getTime() + 86_400_000,
              ),
            }
          : {}),
      },
    });
  }
  const where: Prisma.CourseWhereInput = and.length ? { AND: and } : {};

  const [total, rows] = await Promise.all([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        category: { select: { name: true } },
        instructor: { select: { name: true } },
        _count: { select: { enrollments: true, chapters: true } },
      },
    }),
  ]);

  return {
    total,
    courses: rows.map((c) => ({
      id: c.id,
      title: c.title,
      slug: c.slug,
      subtitle: c.subtitle,
      status: c.status,
      level: c.level,
      deliveryMode: c.deliveryMode,
      thumbnailUrl: c.thumbnailUrl,
      categoryName: c.category.name,
      instructorName: c.instructor.name,
      instructorId: c.instructorId,
      price: c.price.toNumber(),
      discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
      pricingType: c.pricingType,
      enrollments: c._count.enrollments,
      chapters: c._count.chapters,
      updatedAt: c.updatedAt.toISOString(),
    })),
  };
}

export interface CourseStats {
  total: number;
  published: number;
  draft: number;
  pendingReview: number;
  enrollments: number;
}

/** Course counters for the header. Pass `instructorId` to scope to one teacher. */
export async function courseStats(instructorId?: string): Promise<CourseStats> {
  const scope: Prisma.CourseWhereInput = instructorId ? { instructorId } : {};
  const enrollmentScope: Prisma.EnrollmentWhereInput = instructorId
    ? { course: { instructorId } }
    : {};
  const [total, published, draft, pendingReview, enrollments] =
    await Promise.all([
      prisma.course.count({ where: scope }),
      prisma.course.count({ where: { ...scope, status: "PUBLISHED" } }),
      prisma.course.count({ where: { ...scope, status: "DRAFT" } }),
      prisma.course.count({ where: { ...scope, status: "PENDING_REVIEW" } }),
      prisma.enrollment.count({ where: enrollmentScope }),
    ]);
  return { total, published, draft, pendingReview, enrollments };
}

// ── Reads: public catalog + detail ───────────────────────────────────────────

export async function listPublicCourses(opts: {
  categorySlug?: string;
  search?: string;
  take?: number;
}) {
  // The default /courses listing (no search, no category filter) is the common
  // case and changes only when the catalogue does — cache just that one. A
  // search or a category filter is dynamic, so it always reads fresh.
  const isDefault = !opts.categorySlug && !opts.search;
  const memoKey = `${PUBLIC_COURSES_MEMO}:${opts.take ?? 24}`;
  if (isDefault) {
    const hit = readMemo<PublicCourseCard[]>(memoKey);
    if (hit) return hit;
  }
  const and: Prisma.CourseWhereInput[] = [{ status: "PUBLISHED" }];
  if (opts.categorySlug) and.push({ category: { slug: opts.categorySlug } });
  if (opts.search) and.push({ title: { contains: opts.search } });

  const rows = await prisma.course.findMany({
    where: { AND: and },
    orderBy: [
      { isFeatured: "desc" },
      { enrollmentCount: "desc" },
      { publishedAt: "desc" },
    ],
    take: opts.take ?? 24,
    include: {
      category: { select: { name: true, slug: true, icon: true } },
      instructor: { select: { name: true } },
      _count: { select: { chapters: true, enrollments: true } },
    },
  });

  const cards: PublicCourseCard[] = rows.map((c) => ({
    id: c.id,
    title: c.title,
    slug: c.slug,
    subtitle: c.subtitle,
    thumbnailUrl: c.thumbnailUrl,
    level: c.level,
    categoryName: c.category.name,
    categorySlug: c.category.slug,
    icon: c.icon,
    categoryIcon: c.category.icon,
    instructorName: c.instructor.name,
    price: c.price.toNumber(),
    discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
    pricingType: c.pricingType,
    ratingAvg: c.ratingAvg,
    ratingCount: c.ratingCount,
    enrollments: c._count.enrollments,
    chapters: c._count.chapters,
  }));
  if (isDefault) writeMemo(memoKey, cards, PUBLIC_COURSES_TTL_MS);
  return cards;
}

export type PublicCourseCard = {
  id: string;
  title: string;
  slug: string;
  subtitle: string | null;
  thumbnailUrl: string | null;
  level: string;
  categoryName: string;
  categorySlug: string;
  icon: string | null;
  categoryIcon: string | null;
  instructorName: string;
  price: number;
  discountPrice: number | null;
  pricingType: string;
  ratingAvg: number;
  ratingCount: number;
  enrollments: number;
  chapters: number;
};

/**
 * Type-ahead suggestions for the site search boxes. Deliberately narrow: only
 * the fields a dropdown row draws, so the query stays a single indexed scan
 * plus one batched category lookup — this runs on every keystroke (debounced).
 */
export type CourseSuggestion = {
  id: string;
  title: string;
  slug: string;
  thumbnailUrl: string | null;
  categoryName: string;
  level: string;
  price: number;
  discountPrice: number | null;
  pricingType: string;
};

const SUGGESTION_SELECT = {
  id: true,
  title: true,
  slug: true,
  thumbnailUrl: true,
  level: true,
  price: true,
  discountPrice: true,
  pricingType: true,
  category: { select: { name: true } },
} satisfies Prisma.CourseSelect;

type SuggestionRow = Prisma.CourseGetPayload<{
  select: typeof SUGGESTION_SELECT;
}>;

function toSuggestion(c: SuggestionRow): CourseSuggestion {
  return {
    id: c.id,
    title: c.title,
    slug: c.slug,
    thumbnailUrl: c.thumbnailUrl,
    categoryName: c.category.name,
    level: c.level,
    price: c.price.toNumber(),
    discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
    pricingType: c.pricingType,
  };
}

export async function searchPublicCourses(
  query: string,
  take = 6,
): Promise<CourseSuggestion[]> {
  const q = query.trim();
  if (!q) return [];

  const rows = await prisma.course.findMany({
    where: {
      status: "PUBLISHED",
      OR: [{ title: { contains: q } }, { subtitle: { contains: q } }],
    },
    orderBy: [{ isFeatured: "desc" }, { enrollmentCount: "desc" }],
    take,
    select: SUGGESTION_SELECT,
  });
  return rows.map(toSuggestion);
}

/** A homepage "Trending programs" card, straight from the catalogue. */
export type TrendingProgram = {
  id: string;
  title: string;
  slug: string;
  thumbnailUrl: string | null;
  level: string;
  categoryName: string;
  categorySlug: string;
  /** The course's own badge, when it has been given one. */
  icon: string | null;
  /** …and its category's, which it falls back to. */
  categoryIcon: string | null;
  instructorName: string;
  price: number;
  discountPrice: number | null;
  pricingType: string;
  ratingAvg: number;
  ratingCount: number;
  enrollments: number;
  durationMinutes: number;
  isFeatured: boolean;
  /** First three learning objectives — the card's bullet list. */
  highlights: string[];
  /** Shown when a course has no objectives yet, so the card isn't half empty. */
  subtitle: string | null;
};

export async function listTrendingPrograms(
  take = 6,
): Promise<TrendingProgram[]> {
  const rows = await prisma.course.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [
      { isFeatured: "desc" },
      { enrollmentCount: "desc" },
      { publishedAt: "desc" },
    ],
    take,
    select: {
      id: true,
      title: true,
      slug: true,
      subtitle: true,
      thumbnailUrl: true,
      level: true,
      price: true,
      discountPrice: true,
      pricingType: true,
      ratingAvg: true,
      ratingCount: true,
      enrollmentCount: true,
      durationMinutes: true,
      isFeatured: true,
      objectives: true,
      icon: true,
      category: { select: { name: true, slug: true, icon: true } },
      instructor: { select: { name: true } },
    },
  });

  return rows.map((c) => ({
    id: c.id,
    title: c.title,
    slug: c.slug,
    thumbnailUrl: c.thumbnailUrl,
    level: c.level,
    categoryName: c.category.name,
    categorySlug: c.category.slug,
    icon: c.icon,
    categoryIcon: c.category.icon,
    instructorName: c.instructor.name,
    price: c.price.toNumber(),
    discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
    pricingType: c.pricingType,
    ratingAvg: c.ratingAvg,
    ratingCount: c.ratingCount,
    enrollments: c.enrollmentCount,
    durationMinutes: c.durationMinutes,
    isFeatured: c.isFeatured,
    highlights: toStringArray(c.objectives).slice(0, 3),
    subtitle: c.subtitle,
  }));
}

/** The courses behind the "Popular:" chips under the hero search box. */
export async function listPopularCourses(
  take = 6,
): Promise<CourseSuggestion[]> {
  const rows = await prisma.course.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ enrollmentCount: "desc" }, { ratingAvg: "desc" }],
    take,
    select: SUGGESTION_SELECT,
  });
  return rows.map(toSuggestion);
}

export async function getPublicCourseBySlug(slug: string) {
  const c = await prisma.course.findFirst({
    where: { slug, status: "PUBLISHED" },
    include: {
      category: { select: { name: true, slug: true, icon: true } },
      instructor: { select: { name: true, headline: true, avatarUrl: true } },
      chapters: {
        orderBy: { order: "asc" },
        include: {
          lessons: {
            orderBy: { order: "asc" },
            select: {
              id: true,
              title: true,
              type: true,
              durationSeconds: true,
              isPreview: true,
            },
          },
        },
      },
      _count: { select: { enrollments: true, reviews: true } },
    },
  });
  if (!c) return null;

  const lessonCount = c.chapters.reduce(
    (sum, ch) => sum + ch.lessons.length,
    0,
  );
  return {
    id: c.id,
    title: c.title,
    subtitle: c.subtitle,
    slug: c.slug,
    description: c.description,
    thumbnailUrl: c.thumbnailUrl,
    promoVideoUrl: c.promoVideoUrl,
    level: c.level,
    deliveryMode: c.deliveryMode,
    language: c.language,
    price: c.price.toNumber(),
    discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
    pricingType: c.pricingType,
    ratingAvg: c.ratingAvg,
    ratingCount: c.ratingCount,
    tags: toStringArray(c.tags),
    requirements: toStringArray(c.requirements),
    objectives: toStringArray(c.objectives),
    category: c.category,
    instructor: c.instructor,
    display: readCoursePageDisplay(c.pageDisplay),
    enrollments: c._count.enrollments,
    lessonCount,
    chapters: c.chapters.map((ch) => ({
      id: ch.id,
      title: ch.title,
      description: ch.description,
      lessons: ch.lessons,
    })),
  };
}

/**
 * "Students also bought" for the course detail page.
 *
 * Strictly the same category, and the current course is always excluded. A
 * category with nothing else in it returns nothing, and the rail takes itself
 * off the page rather than filling up with unrelated programmes.
 */
export async function listRecommendedCourses(
  courseId: string,
  categorySlug: string,
  take = 3,
): Promise<TrendingProgram[]> {
  const select = {
    id: true,
    title: true,
    slug: true,
    subtitle: true,
    thumbnailUrl: true,
    level: true,
    price: true,
    discountPrice: true,
    pricingType: true,
    ratingAvg: true,
    ratingCount: true,
    enrollmentCount: true,
    durationMinutes: true,
    isFeatured: true,
    objectives: true,
    icon: true,
    category: { select: { name: true, slug: true, icon: true } },
    instructor: { select: { name: true } },
  } satisfies Prisma.CourseSelect;

  const sameCategory = await prisma.course.findMany({
    where: {
      status: "PUBLISHED",
      id: { not: courseId },
      category: { slug: categorySlug },
    },
    orderBy: [{ enrollmentCount: "desc" }, { ratingAvg: "desc" }],
    take,
    select,
  });

  // Same category and nothing else — "which should be from same category only.
  // Else we can keep it hide." A thin category used to be padded out with
  // whatever was popular, which put a cookery course under a coding one.
  const rows = sameCategory;

  return rows.map((c) => ({
    id: c.id,
    title: c.title,
    slug: c.slug,
    thumbnailUrl: c.thumbnailUrl,
    level: c.level,
    categoryName: c.category.name,
    categorySlug: c.category.slug,
    icon: c.icon,
    categoryIcon: c.category.icon,
    instructorName: c.instructor.name,
    price: c.price.toNumber(),
    discountPrice: c.discountPrice ? c.discountPrice.toNumber() : null,
    pricingType: c.pricingType,
    ratingAvg: c.ratingAvg,
    ratingCount: c.ratingCount,
    enrollments: c.enrollmentCount,
    durationMinutes: c.durationMinutes,
    isFeatured: c.isFeatured,
    highlights: toStringArray(c.objectives).slice(0, 3),
    subtitle: c.subtitle,
  }));
}

export interface CourseReview {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  author: string;
  avatarUrl: string | null;
}

/** Published learner reviews for the course detail page. */
export async function listCourseReviews(
  courseId: string,
  take = 6,
): Promise<CourseReview[]> {
  const rows = await prisma.review.findMany({
    where: { courseId, isApproved: true },
    orderBy: [{ createdAt: "desc" }],
    take,
    select: {
      id: true,
      rating: true,
      comment: true,
      createdAt: true,
      user: { select: { name: true, avatarUrl: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    comment: r.comment,
    createdAt: r.createdAt.toISOString(),
    author: r.user.name,
    avatarUrl: r.user.avatarUrl,
  }));
}
