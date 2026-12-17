import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Plus_Jakarta_Sans } from "next/font/google";
import { SmoothScrollProvider } from "@/components/providers/SmoothScrollProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { DesignSyncProvider } from "@/components/providers/DesignSyncProvider";
import { AppDownloadBanner } from "@/components/ui/AppDownloadBanner";
import { CookieConsentBanner } from "@/components/ui/CookieConsentBanner";
import { NotificationGpsPrompt } from "@/components/ui/NotificationGpsPrompt";
import { KamitoChatWidget } from "@/components/chat/KamitoChatWidget";
import Script from "next/script";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
  preload: true,
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});
// CWV: JetBrains_Mono DICABUT (hemat 1 family ≈ 3 file woff2). Kelas
// `font-mono` kini map ke tumpukan monospace sistem di tailwind.config.ts.

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://kaoskami.biz.id";
const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
const cfAnalyticsToken = process.env.NEXT_PUBLIC_CF_WEB_ANALYTICS_TOKEN;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Kaos Kami | Sablon Kaos & Streetwear Makassar",
    template: "%s | Kaos Kami",
  },
  description:
    "Jasa sablon DTF dan belanja kaos streetwear berkualitas di Kota Makassar. Pesan satuan tanpa minimal order atau beli kaos polos katun combed 24s premium siap kirim.",
  keywords: [
    "kaos kami",
    "streetwear makassar",
    "kaos polos combed",
    "sablon dtf makassar",
    "custom kaos satuan",
    "bikin kaos makassar",
    "mockup 3d kaos",
  ],
  authors: [{ name: "Kaos Kami Studio" }],
  openGraph: {
    title: "Kaos Kami | Sablon Kaos & Streetwear Makassar",
    description: "Jasa sablon DTF satuan tanpa minimal order & kaos polos berkualitas di Kota Makassar.",
    url: siteUrl,
    siteName: "Kaos Kami",
    locale: "id_ID",
    type: "website",
    images: [{ url: "/brand/og-image.png", width: 1200, height: 630, alt: "Kaos Kami | Sablon DTF & Kaos Custom Makassar" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Kaos Kami | Sablon Kaos & Streetwear Makassar",
    description: "Jasa sablon DTF satuan tanpa minimal order & kaos polos berkualitas di Kota Makassar.",
    images: ["/brand/og-image.png"],
  },
  icons: {
    icon: [
      { url: "/brand/favicon.png", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/favicon.ico",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  // Default = gallery; script theme-init di bawah menimpa ke #121214 utk dark.
  themeColor: "#F5F4F0",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      data-theme="gallery"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${jakarta.variable}`}
    >
      <head>
        {/* P0 fondasi tema: blocking pre-paint — set data-theme + theme-color
            dari localStorage (default gallery) agar tak flash obsidian. */}
        <script
          id="theme-init"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("kaos-studio-theme");if(t!=="gallery"&&t!=="obsidian"&&t!=="concrete")t="gallery";var d=document.documentElement;d.setAttribute("data-theme",t);d.style.colorScheme=t==="gallery"?"light":"dark";var c=t==="gallery"?"#F8FAFC":"#0B0C10";var m=document.querySelector('meta[name="theme-color"]');if(m){m.setAttribute("content",c);}else{var n=document.createElement("meta");n.name="theme-color";n.content=c;document.head.appendChild(n);}}catch(e){document.documentElement.setAttribute("data-theme","gallery");}})();`,
          }}
        />
      </head>
      <body className="bg-canvas text-text-primary selection:bg-brand-accent selection:text-canvas min-h-screen">
        {/* Cleanup peninggalan Service Worker lama (PWA tidak dipakai — project memakai Capacitor native APK) */}
        <Script id="sw-cleanup" strategy="afterInteractive">
          {`
            if ('serviceWorker' in navigator) {
              navigator.serviceWorker.getRegistrations().then(function(registrations) {
                for (var r of registrations) {
                  r.unregister();
                }
              });
            }
          `}
        </Script>

        {/* Speculation Rules API (Instant Navigation Prefetch untuk Rute Utama) */}
        <script
          type="speculationrules"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              prefetch: [
                {
                  source: "list",
                  urls: ["/studio", "/catalog", "/kalkulator-sablon", "/track"],
                  eagerness: "moderate",
                },
              ],
            }),
          }}
        />

        {/* Google Analytics 4 (Free Tier) */}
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

        {/* Cloudflare Web Analytics (100% Free & Privacy-First) */}
        {cfAnalyticsToken && (
          <Script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={`{"token": "${cfAnalyticsToken}"}`}
            strategy="afterInteractive"
          />
        )}

        {/* Global ChunkLoadError Auto-Recovery */}
        <Script id="chunk-error-recovery" strategy="afterInteractive">
          {`
            window.addEventListener('error', function(e) {
              if (e && e.message && (e.message.indexOf('Loading chunk') !== -1 || e.message.indexOf('ChunkLoadError') !== -1)) {
                var k = 'chk_rel_' + (e.filename || 'app');
                if (!sessionStorage.getItem(k)) {
                  sessionStorage.setItem(k, '1');
                  window.location.reload();
                }
              }
            });
          `}
        </Script>

        <QueryProvider>
          <DesignSyncProvider>
            <SmoothScrollProvider>{children}</SmoothScrollProvider>
            <AppDownloadBanner />
            <CookieConsentBanner />
            <NotificationGpsPrompt />
            <KamitoChatWidget />
          </DesignSyncProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
