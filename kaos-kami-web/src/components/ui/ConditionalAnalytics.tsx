"use client";

import React, { useEffect, useState } from "react";
import Script from "next/script";

const STORAGE_KEY = "kaoskami_cookie_consent_v1";

export function ConditionalAnalytics({
  gaId,
  cfAnalyticsToken,
}: {
  gaId?: string;
  cfAnalyticsToken?: string;
}) {
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    const check = () => {
      try {
        const val = window.localStorage.getItem(STORAGE_KEY) || "";
        setConsented(val.startsWith("accepted:"));
      } catch {
        setConsented(false);
      }
    };
    check();
    window.addEventListener("kaos-cookie-consent-change", check);
    window.addEventListener("storage", check);
    return () => {
      window.removeEventListener("kaos-cookie-consent-change", check);
      window.removeEventListener("storage", check);
    };
  }, []);

  if (!consented) return null;

  return (
    <>
      {gaId && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            strategy="afterInteractive"
          />
          <Script id="ga4-init" strategy="afterInteractive">
            {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', '${gaId}', {
                page_path: window.location.pathname,
              });
            `}
          </Script>
        </>
      )}

      {cfAnalyticsToken && (
        <Script
          defer
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={`{"token": "${cfAnalyticsToken}"}`}
          strategy="afterInteractive"
        />
      )}
    </>
  );
}
