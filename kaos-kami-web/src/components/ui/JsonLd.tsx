"use client";

import React from "react";
import { PRODUCT_DETAILS } from "@/lib/constants";
import {
  SHOP_EMAIL,
  SHOP_INSTAGRAM_URL,
  SHOP_LAT,
  SHOP_LON,
  SHOP_MAPS_URL,
  SHOP_PHONE_DISPLAY,
  SHOP_POSTAL_CODE,
  SHOP_TIKTOK_URL,
  SHOP_WORKSHOP_ADDRESS,
} from "@/lib/shop";

// JSON-LD terpusat (audit H1 — sebelumnya diduplikat di dua cabang return).
export function JsonLd() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://kaoskami.biz.id").replace(/\/+$/, "");
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: PRODUCT_DETAILS.productTitle,
      image: `${siteUrl}/brand/og-image.png`,
      description:
        "Kaos polos katun combed berkualitas dan layanan sablon DTF satuan tanpa minimal order di Kota Makassar.",
      brand: {
        "@type": "Brand",
        name: PRODUCT_DETAILS.brand,
      },
      sku: PRODUCT_DETAILS.sku,
      offers: {
        "@type": "Offer",
        url: siteUrl,
        priceCurrency: PRODUCT_DETAILS.currency,
        price: PRODUCT_DETAILS.priceIdr,
        availability: "https://schema.org/InStock",
        itemCondition: "https://schema.org/NewCondition",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: "Kaos Kami Studio",
      url: siteUrl,
      image: `${siteUrl}/brand/og-image.png`,
      telephone: SHOP_PHONE_DISPLAY,
      email: SHOP_EMAIL,
      priceRange: "Rp 59.000 - Rp 189.000",
      address: {
        "@type": "PostalAddress",
        streetAddress: SHOP_WORKSHOP_ADDRESS,
        addressLocality: "Makassar",
        addressRegion: "Sulawesi Selatan",
        postalCode: SHOP_POSTAL_CODE,
        addressCountry: "ID",
      },
      geo: {
        "@type": "GeoCoordinates",
        latitude: SHOP_LAT,
        longitude: SHOP_LON,
      },
      openingHoursSpecification: [
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
          opens: "09:00",
          closes: "21:00",
        },
      ],
      hasMap: SHOP_MAPS_URL,
      sameAs: [SHOP_INSTAGRAM_URL, SHOP_TIKTOK_URL],
    },
  ];
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}

// Error boundary: CanvasStage crash = fallback, bukan layar hitam (audit H1).
export class CanvasErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { crashed: boolean }
> {
  state = { crashed: false };
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  componentDidCatch(err: unknown) {
    console.error("[Canvas] crash, tampilkan fallback:", err);
  }
  render() {
    return this.state.crashed ? this.props.fallback : this.props.children;
  }
}
