"use client";

import { useCallback, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * "With an option to filter everything as per instructor, courses, batches."
 *
 * The three choices live in the URL, not in component state: the panels are
 * server-rendered from them, so the filtered dashboard is a real address —
 * it survives a refresh, it can be bookmarked, and the office can send
 * "look at this" as a link.
 *
 * Choosing a course clears any batch, because the batch list is itself
 * scoped to the course and a stale batch id would silently return nothing.
 */

/** Base UI's Select has no empty value, so "everyone" needs a sentinel. */
const ALL = "__all";

interface Option {
  id: string;
  label: string;
}

export function DashboardFilters({
  instructors,
  courses,
  batches,
  /** Hidden for an instructor — the answer is always themselves. */
  showInstructor,
}: {
  instructors: Option[];
  courses: Option[];
  batches: Option[];
  showInstructor: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const instructor = params.get("instructor") ?? undefined;
  const course = params.get("course") ?? undefined;
  const batch = params.get("batch") ?? undefined;
  const active = [instructor, course, batch].filter(Boolean).length;

  const setParams = useCallback(
    (next: Record<string, string | undefined>) => {
      const merged = { instructor, course, batch, ...next };
      const p = new URLSearchParams();
      if (merged.instructor) p.set("instructor", merged.instructor);
      if (merged.course) p.set("course", merged.course);
      if (merged.batch) p.set("batch", merged.batch);
      const qs = p.toString();
      // A transition, so the panels keep their current figures on screen
      // while the new ones are fetched instead of flashing skeletons.
      startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname));
    },
    [instructor, course, batch, pathname, router],
  );

  const labelOf = (list: Option[], id: unknown, fallback: string) =>
    (typeof id === "string" && list.find((o) => o.id === id)?.label) || fallback;

  return (
    <div
      className="bg-card ring-foreground/10 flex flex-wrap items-center gap-2 rounded-xl p-3 ring-1"
      data-pending={pending || undefined}
    >
      <span className="text-muted-foreground mr-1 inline-flex items-center gap-1.5 text-xs font-medium">
        <Filter className="size-3.5" />
        Filter
      </span>

      {showInstructor && (
        <Select
          value={instructor ?? ALL}
          onValueChange={(v) =>
            setParams({
              instructor: !v || v === ALL ? undefined : String(v),
              // An instructor's batches are a different set; don't carry one over.
              batch: undefined,
            })
          }
        >
          <SelectTrigger className="w-44">
            <SelectValue>
              {(v) =>
                !v || v === ALL
                  ? "All instructors"
                  : labelOf(instructors, v, "Instructor")
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All instructors</SelectItem>
            {instructors.map((o) => (
              <SelectItem key={o.id} value={o.id}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <Select
        value={course ?? ALL}
        onValueChange={(v) =>
          setParams({
            course: !v || v === ALL ? undefined : String(v),
            batch: undefined,
          })
        }
      >
        <SelectTrigger className="w-48">
          <SelectValue>
            {(v) =>
              !v || v === ALL ? "All courses" : labelOf(courses, v, "Course")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All courses</SelectItem>
          {courses.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={batch ?? ALL}
        onValueChange={(v) =>
          setParams({ batch: !v || v === ALL ? undefined : String(v) })
        }
      >
        <SelectTrigger className="w-44">
          <SelectValue>
            {(v) =>
              !v || v === ALL ? "All batches" : labelOf(batches, v, "Batch")
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All batches</SelectItem>
          {batches.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {active > 0 && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            startTransition(() => router.push(pathname))
          }
          className="text-muted-foreground"
        >
          <X className="size-3.5" />
          Clear
        </Button>
      )}
    </div>
  );
}
