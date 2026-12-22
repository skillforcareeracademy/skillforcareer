import Script from "next/script";

/**
 * The Meta (Facebook) Pixel for the whole public site, from the Pixel id saved
 * under Admin → Ad Integrations. With no id saved this renders nothing and no
 * Meta script loads — exactly like the Google tags in `site-tracking.tsx`.
 *
 * It fires the automatic PageView; the conversion events (Lead, Registration,
 * Purchase) are fired from the forms via `metaPixelTrack`, each carrying the
 * server's event id so the browser and server reports dedup. The server
 * Conversions API is the reliable half — this adds the browser signals
 * (`_fbp` / `_fbc`) and catches events the server can't see, such as ViewContent.
 */
export function SiteMetaPixel({ pixelId }: { pixelId: string }) {
  if (!pixelId) return null;
  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          alt="Meta Pixel"
          title="Meta Pixel"
          src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
        />
      </noscript>
    </>
  );
}
