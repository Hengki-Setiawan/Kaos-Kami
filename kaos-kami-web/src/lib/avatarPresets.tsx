"use client";

import React from "react";

export interface AvatarPreset {
  id: string;
  label: string;
  bg: string;
  accent: string;
  hair: string;
  skin: string;
  shirt: string;
  accessory: "cap" | "beanie" | "glasses" | "hoodie" | "headband" | "bucket" | "none" | "star";
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: "preset:01", label: "Kaos Biru", bg: "#DBEAFE", accent: "#2563EB", hair: "#1E293B", skin: "#F3C6A5", shirt: "#2563EB", accessory: "cap" },
  { id: "preset:02", label: "Hoodie Oranye", bg: "#FFEDD5", accent: "#EA580C", hair: "#27272A", skin: "#E5B28A", shirt: "#EA580C", accessory: "hoodie" },
  { id: "preset:03", label: "Retro Kacamata", bg: "#DCFCE7", accent: "#16A34A", hair: "#3F2E21", skin: "#F6D0B1", shirt: "#16A34A", accessory: "glasses" },
  { id: "preset:04", label: "Beanie Santai", bg: "#F3E8FF", accent: "#7C3AED", hair: "#18181B", skin: "#D9A077", shirt: "#7C3AED", accessory: "beanie" },
  { id: "preset:05", label: "Street Headband", bg: "#FFE4E6", accent: "#E11D48", hair: "#0F172A", skin: "#F3C6A5", shirt: "#E11D48", accessory: "headband" },
  { id: "preset:06", label: "Bucket Hat", bg: "#FEF3C7", accent: "#D97706", hair: "#292524", skin: "#E2AE86", shirt: "#0F172A", accessory: "bucket" },
  { id: "preset:07", label: "Klasik Bersih", bg: "#E0F2FE", accent: "#0284C7", hair: "#1E293B", skin: "#F6D0B1", shirt: "#0284C7", accessory: "none" },
  { id: "preset:08", label: "Edisi Bintang", bg: "#F1F5F9", accent: "#334155", hair: "#0F172A", skin: "#DFAA82", shirt: "#1E293B", accessory: "star" },
];

export function resolveAvatarPreset(image?: string | null, seed?: string | null): AvatarPreset {
  if (image) {
    const found = AVATAR_PRESETS.find((p) => p.id === image);
    if (found) return found;
  }
  const s = (seed || "kaos-kami").trim();
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    hash = s.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_PRESETS[Math.abs(hash) % AVATAR_PRESETS.length]!;
}

/**
 * Avatar karakter SVG ringan & deterministik (0 byte storage, otomatis berbeda per akun).
 */
export function UserAvatar({
  image,
  seed,
  name,
  size = 44,
  className = "",
}: {
  image?: string | null;
  seed?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const p = resolveAvatarPreset(image, seed || name);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={name ? `Avatar ${name}` : "Avatar pengguna"}
      className={`rounded-2xl shrink-0 select-none ${className}`}
    >
      <rect width="64" height="64" rx="18" fill={p.bg} />
      {/* Badan / Baju */}
      <path d="M12 64C12 50 20 44 32 44C44 44 52 50 52 64H12Z" fill={p.shirt} />
      {p.accessory === "hoodie" && (
        <path d="M22 46L32 54L42 46" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2.2" strokeLinecap="round" />
      )}
      {p.accessory === "star" && (
        <path d="M32 50L33.8 54H38L34.6 56.5L35.8 60.5L32 58L28.2 60.5L29.4 56.5L26 54H30.2L32 50Z" fill="#FBBF24" />
      )}
      {/* Leher & Kepala */}
      <rect x="27" y="36" width="10" height="10" rx="4" fill={p.skin} />
      <circle cx="32" cy="28" r="13" fill={p.skin} />
      {/* Rambut dasar */}
      <path d="M19 27C19 18 25 13 32 13C39 13 45 18 45 27C43 22 39 20 32 20C25 20 21 22 19 27Z" fill={p.hair} />
      {/* Mata & Senyum ramah */}
      <circle cx="27" cy="29" r="1.6" fill="#0F172A" />
      <circle cx="37" cy="29" r="1.6" fill="#0F172A" />
      <path d="M28 34.5C29.5 36.2 34.5 36.2 36 34.5" stroke="#0F172A" strokeWidth="1.8" strokeLinecap="round" />

      {/* Aksesori streetwear ringan */}
      {p.accessory === "cap" && (
        <>
          <path d="M19 22C19 14 25 11 32 11C39 11 45 14 45 22H19Z" fill={p.accent} />
          <path d="M17 22H49C50 22 50 24.5 47 24.5H19L17 22Z" fill="#0F172A" />
        </>
      )}
      {p.accessory === "beanie" && (
        <>
          <path d="M20 22C20 13.5 25.5 10 32 10C38.5 10 44 13.5 44 22H20Z" fill={p.accent} />
          <rect x="19" y="19" width="26" height="4.5" rx="2.2" fill="#FFFFFF" fillOpacity="0.3" />
        </>
      )}
      {p.accessory === "bucket" && (
        <>
          <path d="M21 20L24 12H40L43 20H21Z" fill={p.accent} />
          <path d="M15 22C19 19 45 19 49 22L47 24C43 21.5 21 21.5 17 24L15 22Z" fill={p.accent} />
        </>
      )}
      {p.accessory === "headband" && (
        <rect x="19" y="19.5" width="26" height="3.8" rx="1.9" fill={p.accent} />
      )}
      {p.accessory === "glasses" && (
        <g stroke="#0F172A" strokeWidth="1.7">
          <rect x="22" y="26" width="8.5" height="6" rx="2" fill="#FFFFFF" fillOpacity="0.35" />
          <rect x="33.5" y="26" width="8.5" height="6" rx="2" fill="#FFFFFF" fillOpacity="0.35" />
          <line x1="30.5" y1="29" x2="33.5" y2="29" />
        </g>
      )}
    </svg>
  );
}

/**
 * Siluet pakaian SVG ringan untuk desain tersimpan yang belum memiliki thumbnail render 3D.
 */
export function GarmentSilhouette({
  slug,
  title,
  colorHex = "#18181B",
}: {
  slug?: string | null;
  title?: string | null;
  colorHex?: string | null;
}) {
  const haystack = `${slug || ""} ${title || ""}`.toLowerCase();
  const isHoodie = haystack.includes("hoodie") || haystack.includes("jaket") || haystack.includes("jacket");
  const isLong = haystack.includes("longsleeve") || haystack.includes("crewneck") || haystack.includes("sweater") || haystack.includes("lengan panjang");
  const fill = /^#[0-9a-f]{3,8}$/i.test(colorHex || "") ? (colorHex as string) : "#18181B";
  const stroke = "#94A3B8";

  if (isHoodie) {
    return (
      <svg viewBox="0 0 120 120" className="w-28 h-28 drop-shadow-sm" fill="none" aria-hidden="true">
        <path
          d="M44 16C44 10 51 6 60 6C69 6 76 10 76 16L82 28L104 42L96 84H84L86 52L82 104H38L34 52L36 84H24L16 42L38 28L44 16Z"
          fill={fill}
          stroke={stroke}
          strokeOpacity="0.55"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M46 28C51 35 69 35 74 28" stroke={stroke} strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
        <rect x="44" y="68" width="32" height="18" rx="4" stroke={stroke} strokeOpacity="0.4" strokeWidth="1.5" />
      </svg>
    );
  }

  if (isLong) {
    return (
      <svg viewBox="0 0 120 120" className="w-28 h-28 drop-shadow-sm" fill="none" aria-hidden="true">
        <path
          d="M42 22L20 34L12 86L24 88L32 50L34 102H86L88 50L96 88L108 86L100 34L78 22C74 29 46 29 42 22Z"
          fill={fill}
          stroke={stroke}
          strokeOpacity="0.55"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 120" className="w-28 h-28 drop-shadow-sm" fill="none" aria-hidden="true">
      <path
        d="M42 20L18 34L26 54L36 48V102H84V48L94 54L102 34L78 20C74 28 46 28 42 20Z"
        fill={fill}
        stroke={stroke}
        strokeOpacity="0.55"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M44 21C49 28 71 28 76 21" stroke={stroke} strokeOpacity="0.6" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
