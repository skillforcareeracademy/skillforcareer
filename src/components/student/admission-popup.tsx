"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { GraduationCap } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * Shown once a session to a learner who has paid but not yet filled their
 * admission form — "popup bhi aaye usko ki please fill your admission form to
 * complete your admission process." Dismissing it remembers that for the
 * session, so it nudges without nagging on every navigation; the dashboard
 * banner stays until the form is done.
 */
const KEY = "sfc-admission-popup-dismissed";

export function AdmissionPopup() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sessionStorage.getItem(KEY)) return;
    setOpen(true);
  }, []);

  function dismiss() {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* private mode — fine, it just shows again next load */
    }
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && dismiss()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <span className="mb-1 grid size-10 place-items-center rounded-xl bg-primary/10">
            <GraduationCap className="text-primary size-5" />
          </span>
          <DialogTitle>Complete your admission</DialogTitle>
          <DialogDescription>
            Please fill your admission form to complete your admission process. It
            takes about five minutes. You may also read the terms and policy on
            the website.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:justify-end">
          <Button variant="ghost" onClick={dismiss}>
            Later
          </Button>
          <Button
            onClick={() => {
              dismiss();
              router.push("/student/profile/details");
            }}
          >
            Fill the form
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
