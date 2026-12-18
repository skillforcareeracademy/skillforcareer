"use client";

import { useEffect } from "react";
import { metaPixelTrack } from "@/lib/meta-pixel";

/**
 * Fires a Meta Pixel "ViewContent" once, when a content page (a course) is
 * opened. Renders nothing. No-op until the Pixel is configured, so it is safe to
 * leave mounted everywhere. ViewContent is a browser-only signal — there is no
 * server twin — so no event id is needed.
 */
export function MetaViewContent({
  name,
  id,
  value,
  currency = "INR",
}: {
  name?: string;
  id?: string;
  value?: number;
  currency?: string;
}) {
  useEffect(() => {
    metaPixelTrack("ViewContent", {
      ...(name ? { content_name: name } : {}),
      ...(id ? { content_ids: [id], content_type: "product" } : {}),
      ...(value != null ? { value, currency } : {}),
    });
  }, [name, id, value, currency]);
  return null;
}
