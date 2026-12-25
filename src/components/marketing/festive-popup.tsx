"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Season } from "@/lib/season";

const KEY = "sfc-festive-popup-2026";

/**
 * The client's "Christmas Special Offer — FLAT 50% OFF On All Courses" artwork,
 * as a centred popup a few seconds after the page opens. Once per browser
 * session; closes with the button, Esc or a tap outside. Festive season only.
 */
export function FestivePopup({ season }: { season: Season }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!season) return;
    try {
      if (sessionStorage.getItem(KEY)) return;
    } catch {
      /* storage blocked: still show it once for this page view */
    }
    const t = window.setTimeout(() => setOpen(true), 4000);
    return () => window.clearTimeout(t);
  }, [season]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  function close() {
    setOpen(false);
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
  }

  if (!season || !open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px] animate-in fade-in duration-300"
      onClick={close}
      role="dialog"
      aria-modal="true"
      aria-label="Christmas Special Offer: flat 50% off on all courses"
    >
      <div
        className="relative w-full max-w-[460px] animate-in zoom-in-95 duration-300"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close offer"
          title="Close"
          className="absolute -top-3 -right-3 z-10 grid size-10 place-items-center rounded-full bg-white text-slate-900 shadow-lg ring-1 ring-black/10 transition hover:scale-105 focus-visible:ring-4 focus-visible:ring-rose-400 sm:-top-4 sm:-right-4"
        >
          <svg viewBox="0 0 24 24" className="size-5" fill="currentColor" aria-hidden>
            <path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
          </svg>
        </button>
        <Link
          href="/courses"
          onClick={close}
          title="Christmas Special Offer: flat 50% off on all courses. Enroll now"
          className="block overflow-hidden rounded-2xl shadow-2xl ring-4 ring-[#e9c46a]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/share/xmas-offer-popup-2026.jpg"
            alt="Skill For Career Christmas Special Offer: flat 50% off on all courses. Enroll now"
            title="Christmas Special Offer: flat 50% off on all courses"
            width={946}
            height={896}
            className="block h-auto w-full"
          />
        </Link>
      </div>
    </div>
  );
}
