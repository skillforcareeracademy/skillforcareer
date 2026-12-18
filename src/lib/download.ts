/**
 * Trigger a file download reliably, from a click handler.
 *
 * An `<a href download>` rendered through a UI component was silently doing
 * nothing on the office's iPads — Safari ignores the `download` attribute, and a
 * component-wrapped anchor swallowed the navigation. Building a bare anchor and
 * clicking it in the handler works everywhere; the file is still forced to
 * download by the endpoint's own `Content-Disposition: attachment` header.
 */
export function startDownload(url: string): void {
  if (typeof document === "undefined") return;
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  requestAnimationFrame(() => a.remove());
}
