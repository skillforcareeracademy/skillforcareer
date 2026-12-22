import Link from "next/link";
import { Children, isValidElement, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type ButtonLinkProps = Omit<ComponentProps<typeof Button>, "render"> & {
  href: ComponentProps<typeof Link>["href"];
};

/**
 * A Button that renders as a Next.js `<Link>`.
 *
 * Base UI's Button assumes a native `<button>` (`nativeButton` defaults to
 * true); rendering an anchor without correcting that warns and drops button
 * semantics. This wrapper sets `nativeButton={false}` so link-styled buttons
 * stay accessible — use it anywhere a button should navigate.
 */
export function ButtonLink({ href, title, ...props }: ButtonLinkProps) {
  // Every link carries a tooltip/title for SEO; the visible label is the
  // natural one, so it's the default unless the caller passes its own.
  const label = title ?? (textOf(props.children) || undefined);
  return (
    <Button nativeButton={false} render={<Link href={href} />} title={label} {...props} />
  );
}

/** The plain text inside a link's children — icons and other elements skipped. */
export function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => {
      if (typeof child === "string" || typeof child === "number") return String(child);
      if (isValidElement<{ children?: ReactNode }>(child)) return textOf(child.props.children);
      return "";
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
