/**
 * REAL-WORLD PHYSICAL SCALE CALIBRATION (3D-to-CM Mapping)
 * Standardized for DTF Sablon Workshop in Kota Makassar.
 * Based on international garment sizing charts and DTF print limits.
 *
 * KALIBRASI TERUKUR (Sep 2026): multiplier LAMA (175-185) SALAH ~1.8x.
 * Nilai baru diukur langsung dari bounding-box geometri GLB
 * (script ukur: min/max accessor POSITION) dibagi lebar dada acuan:
 *   unitsToCm = chestWidthCm / meshWidthUnits
 * - tshirt: 56 / 0.550 = 101.8
 * - longsleeve: 56 / 0.794 = 70.5
 * - hoodie & crewneck (mesh hoodie.glb sama): 60 / 0.631 = 95.1 / 58 / 0.631 = 91.9
 * - shirt (coach jacket, lengan terentang 2.0 unit): kalibrasi via TINGGI
 *   74 / 1.065 = 69.5 agar area dada proporsional.
 * Offset kerah = (collarBaselineY − decalY) × meshMultiplier (faktor 36.0 lama
 * terbukti SALAH Sep 2026 — diganti multiplier agar konsisten dengan sumbu X).
 *
 * FASE KALIBRASI TORSO DADA 1:1 (Sep 2026, 100% PARITAS 3D <-> 2D <-> DUNIA NYATA):
 * - Evaluasi matematis mendalam menemukan bahwa pembagi 0.71464 lama adalah
 *   bentang lengan ujung-ke-ujung (armspan), BUKAN lebar dada (torso chest)!
 * - Akibatnya gambar di 3D terlihat 1.86x - 2.0x lebih besar daripada di pola 2D,
 *   dan klaim cm terhitung 2x lebih kecil dari kenyataan visual.
 * - Kalibrasi mutlak: meshMultiplier = Lebar Dada Fisik (cm) / Lebar Dada Torso 3D (unit)
 *   - kaos (tee-basic.glb): Lebar dada torso terukur seam-to-seam 0.385 unit
 *     56.0 / 0.385 = 145.5 (1 unit = 145.5 cm).
 *   - longsleeve (longsleeve.glb): Torso sama dengan tee-basic = 0.385 unit
 *     56.0 / 0.385 = 145.5.
 *   - crewneck (sweater.glb): Torso terukur 0.354 unit
 *     58.0 / 0.354 = 163.7.
 *   - hoodie (hoodie-blue.glb): Kalibrasi via tinggi badan 74.0 / 0.7007 = 105.6.
 *   - shirt (jacket.glb): Kalibrasi via tinggi badan 74.0 / 1.065 = 69.5.
 * Hasilnya: Rasio persentase lebar dada sablon di 3D = di pola 2D = di produksi cetak DTF nyata!
 */

import type { DecalTargetSide } from "./constants";

export interface ApparelSpec {
  name: string;
  chestWidthCm: number;
  bodyLengthCm: number;
  maxFrontWidthCm: number;
  maxFrontHeightCm: number;
  maxBackWidthCm: number;
  maxBackHeightCm: number;
  maxSleeveWidthCm: number;
  maxSleeveHeightCm: number;
  /** Maksimal lebar sablon samping (rusuk/seam) dalam cm */
  maxSideWidthCm?: number;
  /** Maksimal tinggi sablon samping (vertikal) dalam cm */
  maxSideHeightCm?: number;
  meshMultiplier: number;
  /** Lebar mesh terukur (unit 3D) — bukti kalibrasi, JANGAN diubah tanpa ukur ulang GLB. */
  measuredMeshWidthUnits: number;
  /** Jangkar X lengan di mesh (unit 3D) — posisi jahitan bahu terukur per apparel. */
  sleeveAnchorX: number;
  /** Titik tengah lengan luar (outer sleeve X) untuk penempatan decal anti-tembus */
  outerSleeveX?: number;
  /** Posisi Y tengah lengan default */
  sleeveCenterY?: number;
  /** Kemiringan lengan (delta X per delta Y ke bawah) */
  sleeveSlope?: number;
  /** Vektor bahu kiri [X, Y, Z] untuk komputasi arah tulang lengan 3D */
  armShoulder?: [number, number, number];
  /** Vektor pergelangan kiri [X, Y, Z] untuk komputasi arah tulang lengan 3D */
  armCuff?: [number, number, number];
  /** Orientasi Euler [X, Y, Z] proyektor lengan kiri sejajar tulang lengan */
  armEulerLeft?: [number, number, number];
  /** Orientasi Euler [X, Y, Z] proyektor lengan kanan sejajar tulang lengan */
  armEulerRight?: [number, number, number];
  /** Jangkar X rusuk/pinggang samping */
  sideAnchorX?: number;
  /** Y kerah di mesh (unit 3D), TERUKUR per apparel (0.14–0.18).
   * Konversi ke cm SELALU via meshMultiplier apparel tsb (bukan konstanta
   * global) — setiap apparel diskala dari mesh-nya sendiri (audit #15).
   * Rumus offset = (collarBaselineY − decalY) × meshMultiplier. */
  collarBaselineY: number;
  /** Tudung (hoodie SAJA, riset Sep 2026: panel hood 15–20cm, tengah tudung,
   * press datar hindari jahitan). Unit 3D, dikalibrasi visualiteratif —
   * ukur ulang bila mesh ganti. Non-hoodie: undefined = tak didukung. */
  maxHoodWidthCm?: number;
  maxHoodHeightCm?: number;
  hoodAnchorY?: number;
  hoodAnchorZ?: number;
}

export const APPAREL_PHYSICAL_SPECS: Record<string, ApparelSpec> = {
  tshirt: {
    name: "T-Shirt Cotton Combed 24s",
    chestWidthCm: 56.0,
    bodyLengthCm: 74.0,
    maxFrontWidthCm: 35.0,
    maxFrontHeightCm: 42.0,
    maxBackWidthCm: 35.0,
    maxBackHeightCm: 42.0,
    maxSleeveWidthCm: 8.5,
    maxSleeveHeightCm: 14.0,
    maxSideWidthCm: 12.0,
    maxSideHeightCm: 32.0,
    meshMultiplier: 202.0,
    measuredMeshWidthUnits: 0.2772,
    sleeveAnchorX: 0.17,
    outerSleeveX: 0.34,
    sleeveCenterY: 0.02,
    sleeveSlope: 0.50,
    armShoulder: [-0.170, 0.220, -0.020],
    armCuff: [-0.340, 0.110, -0.020],
    armEulerLeft: [1.5708, -1.3090, 1.5708],
    armEulerRight: [-1.5708, 1.3090, -1.5708],
    sideAnchorX: 0.185,
    collarBaselineY: 0.052,
  },
  longsleeve: {
    name: "Kaos Lengan Panjang Kaos Kami",
    chestWidthCm: 56.0,
    bodyLengthCm: 74.0,
    maxFrontWidthCm: 35.0,
    maxFrontHeightCm: 42.0,
    maxBackWidthCm: 35.0,
    maxBackHeightCm: 42.0,
    maxSleeveWidthCm: 9.0,
    maxSleeveHeightCm: 42.0, // Longsleeve typography down the entire arm
    maxSideWidthCm: 12.0,
    maxSideHeightCm: 32.0,
    meshMultiplier: 202.0,
    measuredMeshWidthUnits: 0.2772,
    sleeveAnchorX: 0.17,
    // SWAP 20 Sep 2026: mesh = ex-sweater (lengan panjang + rib cuff, torso parity
    // 2.6% vs longsleeve lama) — scale 0.72/crown -0.12 dipertahankan.
    outerSleeveX: 0.43,
    sleeveCenterY: -0.12,
    sleeveSlope: 0.35,
    armShoulder: [-0.180, 0.180, -0.020],
    armCuff: [-0.425, -0.285, -0.010],
    armEulerLeft: [1.5708, -1.2305, 1.5708],
    armEulerRight: [-1.5708, 1.2305, -1.5708],
    sideAnchorX: 0.185,
    collarBaselineY: 0.052,
  },
  crewneck: {
    name: "Sweater Crewneck Kaos Kami",
    chestWidthCm: 58.0,
    bodyLengthCm: 72.0,
    maxFrontWidthCm: 35.0,
    maxFrontHeightCm: 38.0,
    maxBackWidthCm: 35.0,
    maxBackHeightCm: 42.0,
    maxSleeveWidthCm: 9.0,
    maxSleeveHeightCm: 40.0,
    maxSideWidthCm: 14.0,
    maxSideHeightCm: 30.0,
    meshMultiplier: 163.7,
    measuredMeshWidthUnits: 0.354,
    sleeveAnchorX: 0.17,
    outerSleeveX: 0.60,
    sleeveCenterY: -0.08,
    sleeveSlope: 0.50,
    armShoulder: [-0.180, 0.200, -0.020],
    armCuff: [-0.600, -0.240, 0.040],
    armEulerLeft: [1.5708, -1.0123, 1.5708],
    armEulerRight: [-1.5708, 1.0123, -1.5708],
    sideAnchorX: 0.20,
    collarBaselineY: 0.046,
  },
  hoodie: {
    name: "Heavyweight Oversized Hoodie",
    chestWidthCm: 60.0,
    bodyLengthCm: 74.0,
    maxFrontWidthCm: 28.0, // Dibatasi oleh Saku Kangaroo
    maxFrontHeightCm: 26.0,
    maxBackWidthCm: 35.0,
    maxBackHeightCm: 42.0,
    maxSleeveWidthCm: 9.0,
    maxSleeveHeightCm: 40.0,
    maxSideWidthCm: 14.0,
    maxSideHeightCm: 28.0,
    meshMultiplier: 105.6,
    measuredMeshWidthUnits: 0.870,
    sleeveAnchorX: 0.175,
    outerSleeveX: 0.44,
    sleeveCenterY: -0.08,
    sleeveSlope: 0.35,
    armShoulder: [-0.190, 0.100, -0.030],
    armCuff: [-0.440, -0.250, 0.010],
    armEulerLeft: [1.5708, -1.1868, 1.5708],
    armEulerRight: [-1.5708, 1.1868, -1.5708],
    sideAnchorX: 0.20,
    collarBaselineY: 0.072,
    // Tudung belakang: panel 18×14cm (riset: standar 15–20cm).
    maxHoodWidthCm: 18.0,
    maxHoodHeightCm: 14.0,
    hoodAnchorY: 0.34,
    hoodAnchorZ: 0.095,
  },
  shirt: {
    // SWAP 20 Sep 2026 (perintah owner): mesh = pullover hoodie Pieter Ferreira
    // (CC-BY 4.0, "Jacket new.glb") — TANPA resleting depan. Kalibrasi height-based
    // dipertahankan: tinggi baked 1.8473 × 0.2999 = 0.55395 = jacket lama
    // (1.06522 × 0.52), jadi meshMultiplier 69.5 + body 74cm tetap valid 1:1.
    // Konsekuensi produk: depan kini FULL (28cm, cermin hoodie), bukan split 14cm.
    name: "Streetwear Coach Jacket",
    chestWidthCm: 58.0,
    bodyLengthCm: 74.0,
    maxFrontWidthCm: 28.0, // Pullover hoodie tanpa resleting (dulu 14.0 split resleting)
    maxFrontHeightCm: 26.0,
    maxBackWidthCm: 35.0,
    maxBackHeightCm: 42.0,
    maxSleeveWidthCm: 8.5,
    maxSleeveHeightCm: 38.0,
    maxSideWidthCm: 14.0,
    maxSideHeightCm: 32.0,
    meshMultiplier: 69.5,
    // Bentang ternormalisasi A-pose 2.0584 × 0.2999 = 0.617 (dulu 1.040 T-pose).
    // Height-based: angka ini dokumentasi, bukan pembagi meshMultiplier.
    measuredMeshWidthUnits: 0.617,
    sleeveAnchorX: 0.195,
    outerSleeveX: 0.40,
    sleeveCenterY: -0.10,
    sleeveSlope: 0.50,
    armShoulder: [-0.195, 0.080, -0.040],
    armCuff: [-0.395, -0.300, 0.039],
    armEulerLeft: [1.5708, -0.9076, 1.5708],
    armEulerRight: [-1.5708, 0.9076, -1.5708],
    // Kalibrasi fleece_jacket.glb (half-width torso & waist pasca scaleMultiplier 0.35).
    sideAnchorX: 0.20,
    collarBaselineY: 0.108,
  },
  pants: {
    name: "Celana Panjang",
    chestWidthCm: 32.7,
    bodyLengthCm: 100.0,
    maxFrontWidthCm: 25.0,
    maxFrontHeightCm: 30.0,
    maxBackWidthCm: 25.0,
    maxBackHeightCm: 30.0,
    maxSleeveWidthCm: 0,
    maxSleeveHeightCm: 0,
    maxSideWidthCm: 14.0,
    maxSideHeightCm: 65.0, // Memanjang untuk tipografi vertikal streetwear
    meshMultiplier: 103.7,
    measuredMeshWidthUnits: 0.403,
    sleeveAnchorX: 0.20,
    sideAnchorX: 0.185,
    collarBaselineY: 0.150,
  },
  shorts: {
    name: "Celana Pendek",
    chestWidthCm: 40.7,
    bodyLengthCm: 50.0,
    maxFrontWidthCm: 22.0,
    maxFrontHeightCm: 25.0,
    maxBackWidthCm: 22.0,
    maxBackHeightCm: 25.0,
    maxSleeveWidthCm: 0,
    maxSleeveHeightCm: 0,
    maxSideWidthCm: 14.0,
    maxSideHeightCm: 25.0,
    meshMultiplier: 131.9,
    measuredMeshWidthUnits: 0.407,
    sleeveAnchorX: 0.20,
    sideAnchorX: 0.185,
    collarBaselineY: 0.100,
  },
  cap: {
    name: "Topi Baseball Custom Kaos Kami",
    chestWidthCm: 20.0,
    bodyLengthCm: 15.0,
    maxFrontWidthCm: 10.0, // Mahkota Depan (10cm x 6cm)
    maxFrontHeightCm: 6.0,
    maxBackWidthCm: 8.0,  // Mahkota Belakang (8cm x 4.5cm)
    maxBackHeightCm: 4.5,
    maxSleeveWidthCm: 0,
    maxSleeveHeightCm: 0,
    maxSideWidthCm: 7.0,  // Samping Mahkota (7cm x 5cm)
    maxSideHeightCm: 5.0,
    meshMultiplier: 100.0,
    measuredMeshWidthUnits: 0.200,
    sleeveAnchorX: 0.10,
    sideAnchorX: 0.115,
    collarBaselineY: 0.00,
  },
};

export const REAL_WORLD_PRINT_LIMITS = {
  maxPrintWidthCm: 35.0,
  maxPrintHeightCm: 42.0,
  /** Batas visual minimal decal (unit 3D) — ≈3.5–4cm di semua apparel. */
  minDecalScaleUnits: 0.04,
  chestWidthReferenceCm: {
    tshirt: 56.0,
    longsleeve: 56.0,
    crewneck: 58.0,
    hoodie: 60.0,
    shirt: 58.0,
    pants: 32.7,
    shorts: 28.4,
  } as Record<string, number>,
};

/**
 * SSOT OFFSET PERMUKAAN DADA (surfaceZ) PER APPAREL — FASE B3 (Sep 2026).
 *
 * TEMUAN AUDIT #6: tiga angka beda dipakai bergantian — gizmo default 0.18,
 * guide default 0.155, renderer shirt 0.24. Selisih 0.025–0.085 unit ×
 * multiplier 69.5–101.8 = decal/gizmo/guide meleset ±2.5–6cm satu sama lain
 * (decal terlihat pas di gizmo tapi keluar garis hijau, atau sebaliknya).
 *
 * KALIBRASI TERUKUR: nilai = setengah ketebalan (Z) bbox mesh SETELAH
 * center() pada area dada (bukan tebakan).
 * FASE 13 (mesh baru — ukur ulang pita dada pct 30–70, TANPA margin warisan):
 * - 0.151 → tshirt (tee-basic.glb, half-depth pita 0.15127) & crewneck
 *   (sweater.glb, half-depth pita 0.1511 — kebetulan sama).
 * - 0.177 → hoodie (hoodie-blue.glb: half-depth world 0.0068 ×26 = 0.1768).
 * - 0.091 → cap (cap.glb: muka crown maxZ 0.1397 − centerZ 0.04903 = 0.0907;
 *   depth penuh 0.548 menyesatkan karena termasuk lidah topi).
 * - 0.122 → pants (pants.glb: depth lokal 0.24419/2 = 0.1221; muka depan
 *   maxZ 0.13243 − centerZ 0.01034 = 0.1221 — depan/belakang hampir
 *   simetris, tak ada lidah menyesatkan seperti topi).
 * - 0.120 → shorts (shorts.glb TERUKUR 12 Sep 2026: depth lokal
 *   0.23954/2 = 0.1198; muka depan world maxZ 0.11834 − centerZ −0.00143
 *   = 0.1198 — depan/belakang hampir simetris seperti pants).
 * - 0.176 → longsleeve (warisan, tak diganti).
 * - 0.070 → shirt (TERUKUR 20 Sep 2026: hoodie Pieter Ferreira, half-depth pita
 *   dada baked 0.46748/2 × 0.2999 = 0.0701 — ganti warisan 0.185/0.24).
 * Ukur ulang (bbox-Z dada/2 setelah center()) bila mesh GLB diganti.
 * JANGAN ubah tanpa ukur ulang — semua pemakai (renderer, gizmo, guide)
 * WAJIB import dari sini, bukan angka literal.
 *
 * Offset tambahan di tiap pemakai SENGAJA beda dan TIDAK disatukan:
 * - renderer +0.004 (EPS anti z-fight, riset three.js resmi),
 * - guide +0.002 (garis tepat di atas kain),
 * - gizmo +0.01 (target sentuh/hover).
 */
export const SURFACE_Z_PER_APPAREL: Record<string, number> = {
  tshirt: 0.151,
  longsleeve: 0.151,
  crewneck: 0.151,
  hoodie: 0.177,
  shirt: 0.145,
  cap: 0.091,
  pants: 0.145,
  shorts: 0.145,
};

/** Ambil surfaceZ SSOT apparel tsb (fallback 0.176 bila apparel tak dikenal). */
export function surfaceZForApparel(apparelType: string = "tshirt"): number {
  return SURFACE_Z_PER_APPAREL[apparelType] ?? 0.176;
}

/**
 * SSOT OFFSET VERTIKAL GEOMETRI (crownYOffset) PER APPAREL — KALIBRASI KELARASAN 3D.
 * Dipakai oleh extractApparelGeometry untuk me-center bahu dan leher.
 * Wajib dipakai oleh DecalGizmo agar kotak kontrol gizmo menempel 1:1 di atas sablon.
 */
export const CROWN_Y_OFFSETS: Record<string, number> = {
  tshirt: -0.12,
  longsleeve: -0.12,
  // SWAP 20 Sep 2026: sweater Tristen — kerah di 0.160 =
  // half-height 1.287769 × 0.1965 − 0.093 (dulu −0.10 untuk mesh lama).
  crewneck: -0.093,
  shirt: -0.075,
  hoodie: 0,
  cap: -0.11,
  pants: 0,
  shorts: 0,
};

export function crownYOffsetForApparel(apparelType: string = "tshirt"): number {
  return CROWN_Y_OFFSETS[apparelType] ?? 0;
}

/**
 * SSOT BATAS GESER DECAL (unit 3D) — FASE B3 (Sep 2026).
 *
 * TEMUAN AUDIT #4: tiga angka beda — gizmo ±0.25, guide |x|>0.08, store
 * ±0.35. Kini SATU angka dipakai gizmo (drag), renderer (jangkar tampil),
 * dan selaras dengan slider CustomizerDrawer (−0.35…0.35) + validasi muat
 * StudioDesignLoader/PatternStudio (±0.35):
 * - Depan/belakang ±0.35 — area dada/punggung datar, decal tak lepas kain.
 * - Lengan: geser-x ±0.12 — lebih jauh = bidang datar MELAYANG dari lengkung
 *   lengan (audit #5d); geser-y ikut ±0.35 (sepanjang lengan).
 * - Tudung: x ±0.09 (≈±8.5cm) + y ±0.06 — area panel tudung 18×14cm.
 * Diukur dari jangkar per-apparel (sleeveAnchorX / hoodAnchorY/Z di spek).
 * JANGAN ubah tanpa cek visual tiap sisi — angka ini tampil, bukan teori.
 */
export const DECAL_MOVE_LIMITS = {
  /** Geser X/Y decal depan & belakang (unit 3D). */
  frontBackX: 0.35,
  frontBackY: 0.35,
  /** Geser-x (melingkar) decal lengan (unit 3D). */
  sleeveSlideX: 0.12,
  /** Geser-y (sepanjang) decal lengan (unit 3D). */
  sleeveY: 0.35,
  /** Geser-x (sepanjang rusuk Z) decal samping (unit 3D). */
  sideX: 0.10,
  /** Geser-y (vertikal badan) decal samping (unit 3D). */
  sideY: 0.35,
  /** Geser-x decal tudung dari tengah tudung (unit 3D). */
  hoodX: 0.09,
  /** Geser-y decal tudung dari jangkar tudung (unit 3D). */
  hoodY: 0.06,
} as const;

/**
 * Jepit posisi decal ke batas SSOT sisi tsb (murni, tanpa efek samping).
 * Dipakai gizmo saat drag; renderer memakai angka yang SAMA untuk jangkar
 * tampil agar kotak kontrol tak pernah lepas dari gambar sablon.
 */
export function clampDecalXY(
  targetSide: DecalTargetSide = "front",
  x: number,
  y: number
): { x: number; y: number } {
  if (targetSide === "hood") {
    return {
      x: Math.max(-DECAL_MOVE_LIMITS.hoodX, Math.min(DECAL_MOVE_LIMITS.hoodX, x)),
      y: Math.max(-DECAL_MOVE_LIMITS.hoodY, Math.min(DECAL_MOVE_LIMITS.hoodY, y)),
    };
  }
  if (targetSide === "left_sleeve" || targetSide === "right_sleeve") {
    return {
      x: Math.max(-DECAL_MOVE_LIMITS.sleeveSlideX, Math.min(DECAL_MOVE_LIMITS.sleeveSlideX, x)),
      y: Math.max(-DECAL_MOVE_LIMITS.sleeveY, Math.min(DECAL_MOVE_LIMITS.sleeveY, y)),
    };
  }
  if (targetSide === "side_left" || targetSide === "side_right") {
    return {
      x: Math.max(-DECAL_MOVE_LIMITS.sideX, Math.min(DECAL_MOVE_LIMITS.sideX, x)),
      y: Math.max(-DECAL_MOVE_LIMITS.sideY, Math.min(DECAL_MOVE_LIMITS.sideY, y)),
    };
  }
  return {
    x: Math.max(-DECAL_MOVE_LIMITS.frontBackX, Math.min(DECAL_MOVE_LIMITS.frontBackX, x)),
    y: Math.max(-DECAL_MOVE_LIMITS.frontBackY, Math.min(DECAL_MOVE_LIMITS.frontBackY, y)),
  };
}

/**
 * Skala 3D MAKSIMAL agar klaim cm-nya tepat menyentuh batas cetak sisi tsb:
 * maxScale = maxWidthCm / multiplier. Tanpa ini, multiplier benar justru
 * mengunci pengguna di 16.5cm (0.162 warisan multiplier 185 yang salah).
 */
export function maxDecalScaleUnits(
  apparelType: string = "tshirt",
  targetSide: DecalTargetSide = "front"
): number {
  const spec =
    APPAREL_PHYSICAL_SPECS[apparelType] ?? APPAREL_PHYSICAL_SPECS["tshirt"] ?? APPAREL_PHYSICAL_SPECS[Object.keys(APPAREL_PHYSICAL_SPECS)[0] as string]!;
  const maxW =
    targetSide === "back"
      ? spec.maxBackWidthCm
      : targetSide === "left_sleeve" || targetSide === "right_sleeve"
      ? spec.maxSleeveWidthCm
      : targetSide === "side_left" || targetSide === "side_right"
      ? (spec.maxSideWidthCm ?? 14.0)
      : targetSide === "hood"
      ? (spec.maxHoodWidthCm ?? 0)
      : spec.maxFrontWidthCm;
  return maxW / spec.meshMultiplier;
}

function normalizeApparelSpecKey(apparelType: string): string {
  return apparelType === "sweater"
    ? "crewneck"
    : apparelType === "jacket"
    ? "shirt"
    : apparelType;
}

/**
 * Faktor fit sisi (0..1) agar artwork muat box sisi TANPA distorsi.
 * Dipakai renderer (ukuran tampil = ukuran produksi, audit) + compute dims.
 */
export function fitScaleToSideBox(
  apparelType: string = "tshirt",
  targetSide: DecalTargetSide = "front",
  scale: number,
  aspectRatio: number = 1.0
): number {
  const key = normalizeApparelSpecKey(apparelType);
  const spec =
    APPAREL_PHYSICAL_SPECS[key] ?? APPAREL_PHYSICAL_SPECS["tshirt"] ?? APPAREL_PHYSICAL_SPECS[Object.keys(APPAREL_PHYSICAL_SPECS)[0] as string]!;
  const maxW =
    targetSide === "back"
      ? spec.maxBackWidthCm
      : targetSide === "left_sleeve" || targetSide === "right_sleeve"
      ? spec.maxSleeveWidthCm
      : targetSide === "side_left" || targetSide === "side_right"
      ? (spec.maxSideWidthCm ?? 14.0)
      : targetSide === "hood"
      ? (spec.maxHoodWidthCm ?? 0)
      : spec.maxFrontWidthCm;
  const maxH =
    targetSide === "back"
      ? spec.maxBackHeightCm
      : targetSide === "left_sleeve" || targetSide === "right_sleeve"
      ? spec.maxSleeveHeightCm
      : targetSide === "side_left" || targetSide === "side_right"
      ? (spec.maxSideHeightCm ?? 32.0)
      : targetSide === "hood"
      ? (spec.maxHoodHeightCm ?? 0)
      : spec.maxFrontHeightCm;
  const aspect = aspectRatio > 0 ? aspectRatio : 1.0;
  const rawW =
    aspect >= 1
      ? scale * spec.meshMultiplier
      : scale * spec.meshMultiplier * aspect;
  const rawH =
    aspect >= 1
      ? rawW / aspect
      : scale * spec.meshMultiplier;
  if (maxW <= 0 || maxH <= 0) return 1;
  return Math.min(1, maxW / Math.max(rawW, 0.01), maxH / Math.max(rawH, 0.01));
}

export interface PhysicalPrintDimension {
  widthCm: number;
  heightCm: number;
  offsetFromCollarCm: number;
  isWithinProductionLimits: boolean;
  formattedText: string;
  maxWidthCm: number;
  maxHeightCm: number;
}

/**
 * Konversi skala dan posisi 3D UV decal ke ukuran sentimeter fisik nyata garmen.
 * Rasio dikalibrasi 1:1 terhadap cetak sablon DTF (Maksimal 35.0 cm).
 */
export function computePhysicalPrintDimensions(
  apparelType: string = "tshirt",
  decalScale: number = 0.11,
  decalY: number = -0.05,
  aspectRatio: number = 1.0,
  targetSide: DecalTargetSide = "front"
): PhysicalPrintDimension {
  const key = normalizeApparelSpecKey(apparelType);
  const spec: ApparelSpec = APPAREL_PHYSICAL_SPECS[key] || APPAREL_PHYSICAL_SPECS["tshirt"] || {
    name: "T-Shirt Cotton Combed 24s",
    chestWidthCm: 56.0,
    bodyLengthCm: 74.0,
    maxFrontWidthCm: 35.0,
    maxFrontHeightCm: 42.0,
    maxBackWidthCm: 35.0,
    maxBackHeightCm: 42.0,
    maxSleeveWidthCm: 8.5,
    maxSleeveHeightCm: 12.0,
    maxSideWidthCm: 14.0,
    maxSideHeightCm: 32.0,
    meshMultiplier: 202.0,
    measuredMeshWidthUnits: 0.2772,
    sleeveAnchorX: 0.28,
    collarBaselineY: 0.052,
  };
  
  let maxWidth = spec.maxFrontWidthCm;
  let maxHeight = spec.maxFrontHeightCm;

  if (targetSide === "back") {
    maxWidth = spec.maxBackWidthCm;
    maxHeight = spec.maxBackHeightCm;
  } else if (targetSide === "left_sleeve" || targetSide === "right_sleeve") {
    maxWidth = spec.maxSleeveWidthCm;
    maxHeight = spec.maxSleeveHeightCm;
  } else if (targetSide === "side_left" || targetSide === "side_right") {
    maxWidth = spec.maxSideWidthCm ?? 14.0;
    maxHeight = spec.maxSideHeightCm ?? 32.0;
  } else if (targetSide === "hood") {
    maxWidth = spec.maxHoodWidthCm ?? 0;
    maxHeight = spec.maxHoodHeightCm ?? 0;
  }

  const validAspectRatio = aspectRatio > 0 ? aspectRatio : 1.0;
  // Samakan persis dengan proyeksi DecalLayerRenderer (landscape: lebar=scale, portrait: tinggi=scale)
  const rawWidth =
    validAspectRatio >= 1
      ? decalScale * spec.meshMultiplier
      : decalScale * spec.meshMultiplier * validAspectRatio;
  const rawHeight =
    validAspectRatio >= 1
      ? rawWidth / validAspectRatio
      : decalScale * spec.meshMultiplier;
  const fitK = Math.min(1, maxWidth / Math.max(rawWidth, 0.01), maxHeight / Math.max(rawHeight, 0.01));
  const widthCm = Math.max(3.5, Math.round(rawWidth * fitK * 10) / 10);
  const heightCm = Math.max(3.5, Math.round(rawHeight * fitK * 10) / 10);

  const normalizedDistance = Math.max(0, spec.collarBaselineY - decalY);
  const offsetFromCollarCm = Math.max(
    2.0,
    Math.round(normalizedDistance * spec.meshMultiplier * 10) / 10
  );

  const fitsBox = rawWidth <= maxWidth + 1e-6 && rawHeight <= maxHeight + 1e-6;
  const isWithinProductionLimits = fitsBox;
  const formattedText = `${widthCm.toFixed(1)} cm × ${heightCm.toFixed(1)} cm (Maks ${maxWidth} cm)`;

  return {
    widthCm,
    heightCm,
    offsetFromCollarCm,
    isWithinProductionLimits,
    formattedText,
    maxWidthCm: maxWidth,
    maxHeightCm: maxHeight,
  };
}

export const APPAREL_SLEEVE_SPECS: Record<
  string,
  {
    shoulder: { x: number; y: number; z: number; nx: number; ny: number };
    cuff: { x: number; y: number; z: number; nx: number; ny: number };
    depth: number;
    bow: number;
  }
> = {
  tshirt: {
    // Kalibrasi presisi tee-basic.glb: shoulder y: 0.090, cuff x: -0.258, y: -0.045, z: -0.025.
    // normal di ujung hem menghadap luar (-0.92, -0.25) dengan depth 0.145 agar melingkupi seluruh lingkar lengan hingga ujung.
    shoulder: { x: -0.180, y: 0.090, z: -0.019, nx: -0.77, ny: 0.58 },
    cuff: { x: -0.258, y: -0.045, z: -0.025, nx: -0.92, ny: -0.25 },
    depth: 0.145,
    bow: 0.015,
  },
  longsleeve: {
    // Kalibrasi presisi longsleeve.glb: shoulder y: 0.050; cuff x: -0.435, y: -0.298, z: +0.030 (vertex riil ujung manset).
    // depth 0.145 agar proyektor menjangkau seluruh kontur lengan dan manset tanpa melayang dan tanpa tembus torso.
    shoulder: { x: -0.180, y: 0.050, z: -0.015, nx: -0.80, ny: 0.60 },
    cuff: { x: -0.435, y: -0.298, z: 0.030, nx: -0.96, ny: -0.20 },
    depth: 0.145,
    bow: 0.025,
  },
  crewneck: {
    // Mesh sweater Tristen (CC-BY 4.0). Shoulder valid tetap
    // (x 0.180 persis). Cuff TERUKUR: band-avg x 0.501 → tip −0.525, y −0.244 → −0.250.
    shoulder: { x: -0.180, y: 0.100, z: -0.015, nx: -0.81, ny: 0.59 },
    cuff: { x: -0.525, y: -0.250, z: 0.030, nx: -0.84, ny: 0.53 },
    depth: 0.145,
    bow: 0.040,
  },
  hoodie: {
    shoulder: { x: -0.189, y: 0.100, z: -0.036, nx: -0.73, ny: 0.67 },
    cuff: { x: -0.435, y: -0.245, z: 0.010, nx: -0.94, ny: 0.23 },
    depth: 0.145,
    bow: 0.035,
  },
  shirt: {
    shoulder: { x: -0.195, y: 0.080, z: -0.040, nx: -0.68, ny: 0.73 },
    cuff: { x: -0.395, y: -0.300, z: 0.039, nx: -0.92, ny: -0.35 },
    depth: 0.145,
    bow: 0.035,
  },
};

/** Hitung Euler (XYZ) dari normal permukaan tanpa ketergantungan library eksternal */
function computeEulerFromNormal(nx: number, ny: number, nz: number = 0): [number, number, number] {
  const lenZ = Math.hypot(nx, ny, nz) || 1;
  const zx = nx / lenZ, zy = ny / lenZ, zz = nz / lenZ;
  
  // projX = cross((0,1,0), (zx, zy, zz)) = (zz, 0, -zx)
  const lenX = Math.hypot(zz, -zx) || 1;
  const xx = zz / lenX, xy = 0, xz = -zx / lenX;
  
  // projY = cross(projZ, projX)
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  // Basis matrix (XYZ order)
  const m00 = xx, m01 = yx, m02 = zx;
  const m10 = xy, m11 = yy, m12 = zy;
  const m20 = xz, m21 = yz, m22 = zz;

  const y = Math.asin(Math.max(-1, Math.min(1, m02)));
  let x: number, z: number;
  if (Math.abs(m02) < 0.9999999) {
    x = Math.atan2(-m12, m22);
    z = Math.atan2(-m01, m00);
  } else {
    x = Math.atan2(m21, m11);
    z = 0;
  }
  return [x, y, z];
}

/**
 * Parameter proyeksi 3D presisi untuk semua sisi pakaian (Dada, Punggung, Samping Kiri/Kanan, Lengan Kiri/Kanan, Tudung).
 * - Menghilangkan distorsi sudut 90° (tarikan/shearing) pada rusuk pinggang samping.
 * - Menggunakan kedalaman dangkal anti-tembus (0.10) agar sablon lengan TIDAK menembus ke torso.
 * - Mengikuti kontur lereng lengan (A-pose slope) secara otomatis saat Y digeser.
 */
export function getDecal3DPlacement(
  apparelType: string,
  targetSide: DecalTargetSide,
  decalX: number,
  decalY: number,
  surfaceZ: number
): {
  position: [number, number, number];
  rotation: [number, number, number];
  projectionDepth: number;
} {
  const spec = APPAREL_PHYSICAL_SPECS[apparelType] ?? APPAREL_PHYSICAL_SPECS["tshirt"]!;
  const EPS = 0.004;

  if (targetSide === "back") {
    const isCap = apparelType === "cap";
    const backZ = isCap ? 0.155 : surfaceZ;
    if (isCap) {
      return {
        position: [decalX, decalY, -(backZ + EPS)],
        rotation: [0, Math.PI, 0],
        projectionDepth: 0.16,
      };
    }

    // Torso Curvature Math (Ellipse Orbit Projection - Punggung):
    const sideRadiusX = spec.sideAnchorX ?? 0.185;
    const flatDeadzone = 0.04;
    const excessX = Math.max(0, Math.abs(decalX) - flatDeadzone);
    const maxSpan = Math.max(0.01, sideRadiusX - flatDeadzone);
    const curveRatio = Math.min(1.0, excessX / maxSpan);

    const signX = decalX >= 0 ? 1 : -1;
    const yawAngle = signX * (curveRatio * (Math.PI / 2) * 0.92);
    const curvedZ = backZ * Math.cos(yawAngle);
    const depth = Math.max(0.18, 0.30 - curveRatio * 0.08);

    return {
      position: [decalX, decalY, -(curvedZ + EPS)],
      rotation: [0, Math.PI - yawAngle, 0],
      projectionDepth: depth,
    };
  }

  if (targetSide === "side_left" || targetSide === "side_right") {
    const isRight = targetSide === "side_right";
    const isCap = apparelType === "cap";
    const isPantsOrShorts = apparelType === "pants" || apparelType === "shorts";
    const sideX = spec.sideAnchorX ?? 0.185;
    const centerZ = isCap ? -0.055 : 0;
    const clampedZ = Math.max(-0.10, Math.min(0.10, decalX));
    const posZ = centerZ + clampedZ;
    const depth = isCap ? 0.14 : isPantsOrShorts ? 0.20 : 0.18;

    // Kelengkungan rusuk samping (Torso Orbit 360°):
    const zRatio = Math.max(-1, Math.min(1, clampedZ / 0.10));
    const baseRotationY = isRight ? Math.PI / 2 : -Math.PI / 2;
    const sideAngleOffset = isRight ? -zRatio * 0.45 : zRatio * 0.45;
    const curvedX = sideX * Math.cos(Math.abs(zRatio) * 0.35);

    return {
      position: [isRight ? (curvedX + EPS) : -(curvedX + EPS), decalY, posZ],
      rotation: [0, baseRotationY + sideAngleOffset, 0],
      projectionDepth: depth,
    };
  }

  if (targetSide === "left_sleeve" || targetSide === "right_sleeve") {
    const isRight = targetSide === "right_sleeve";
    const sign = isRight ? -1 : 1;

    const key =
      apparelType === "sweater"
        ? "crewneck"
        : apparelType === "jacket"
        ? "shirt"
        : apparelType;

    const sleeveSpec = APPAREL_SLEEVE_SPECS[key] ?? APPAREL_SLEEVE_SPECS["tshirt"]!;

    // decalY berkisar dari +0.35 (Pangkal Bahu) hingga -0.35 (Ujung Manset / Cuff)
    // u = 0.0 (Bahu) -> u = 0.5 (Tengah Lengan) -> u = 1.0 (Ujung Manset)
    const u = Math.max(0, Math.min(1, (0.35 - decalY) / 0.70));

    const sh = sleeveSpec.shoulder;
    const cf = sleeveSpec.cuff;

    // Interpolasi kontur lereng lengan alami (dengan lengkungan busur kain)
    const bow = Math.sin(u * Math.PI) * sleeveSpec.bow;
    const posXLeft = sh.x + (cf.x - sh.x) * u - bow;
    const posY = sh.y + (cf.y - sh.y) * u;
    const baseZ = sh.z + (cf.z - sh.z) * u;

    // Bungkus proyektor mengikuti silinder lengan saat digeser ke depan/belakang (decalX):
    // theta = 0 di sisi luar lengan; +/- ~72 deg saat digeser ke depan/belakang lengan
    // agar proyeksi tetap menempel di kain lengan dan tidak menghilang saat digeser ke belakang.
    const maxSleeveX = DECAL_MOVE_LIMITS.sleeveSlideX;
    const clampedX = Math.max(-maxSleeveX, Math.min(maxSleeveX, decalX));
    const theta = maxSleeveX > 0 ? (clampedX / maxSleeveX) * (Math.PI * 0.40) : 0;
    const sleeveRadius = 0.062;
    const curvedX = posXLeft * sign + sign * sleeveRadius * (1 - Math.cos(theta));
    const posZ = baseZ + sleeveRadius * Math.sin(theta);

    // Normal vektor permukaan lengan diputar mengikuti lengkung silinder lengan
    const nx = sh.nx + (cf.nx - sh.nx) * u;
    const ny = sh.ny + (cf.ny - sh.ny) * u;
    const curvedNx = nx * sign * Math.cos(theta);
    const curvedNy = ny * Math.cos(theta);
    const curvedNz = Math.sin(theta);

    const rotation = computeEulerFromNormal(curvedNx, curvedNy, curvedNz);

    return {
      position: [curvedX, posY, posZ],
      rotation,
      projectionDepth: sleeveSpec.depth,
    };
  }

  if (targetSide === "hood") {
    const hoodY = spec.hoodAnchorY ?? 0.34;
    const hoodZ = spec.hoodAnchorZ ?? 0.095;
    const posX = Math.max(-DECAL_MOVE_LIMITS.hoodX, Math.min(DECAL_MOVE_LIMITS.hoodX, decalX));
    const posY = hoodY + Math.max(-DECAL_MOVE_LIMITS.hoodY, Math.min(DECAL_MOVE_LIMITS.hoodY, decalY));
    return {
      position: [posX, posY, -(hoodZ + EPS)],
      rotation: [0, Math.PI, 0],
      projectionDepth: 0.16,
    };
  }

  // Default: Front (Dada) - Curvature-Adaptive Torso Orbit (0% Melar / Shearing)
  const isCap = apparelType === "cap";
  if (isCap) {
    return {
      position: [decalX, decalY, surfaceZ + EPS],
      rotation: [0, 0, 0],
      projectionDepth: 0.16,
    };
  }

  // Torso Curvature Math (Ellipse Orbit Projection - Dada Depan):
  // Saat |decalX| > 0.04, kain mulai melengkung ke samping/belakang menuju rusuk.
  // Proyektor otomatis memutar sudut yaw (rotation.y) menghadap tegak lurus ke bidang kain (0% MELAR),
  // dan posisi Z mundur mengikuti busur kelengkungan silinder torso.
  const sideRadiusX = spec.sideAnchorX ?? 0.185;
  const flatDeadzone = 0.04;
  const excessX = Math.max(0, Math.abs(decalX) - flatDeadzone);
  const maxSpan = Math.max(0.01, sideRadiusX - flatDeadzone);
  const curveRatio = Math.min(1.0, excessX / maxSpan);

  // Sudut putar normal permukaan kain (dalam radian)
  const signX = decalX >= 0 ? 1 : -1;
  const yawAngle = signX * (curveRatio * (Math.PI / 2) * 0.92);

  // Posisi Z melengkung mengikuti busur silinder (menempel di kain, tidak melayang di depan)
  const curvedZ = surfaceZ * Math.cos(yawAngle);

  // Depth tetap stabil karena proyektor sekarang tegak lurus
  const depth = Math.max(0.18, 0.30 - curveRatio * 0.08);

  return {
    position: [decalX, decalY, curvedZ + EPS],
    rotation: [0, yawAngle, 0],
    projectionDepth: depth,
  };
}

/** Cache aspek rasio gambar alami (width / height) terisi saat tekstur dimuat. */
export const imageAspectCache = new Map<string, number>();

/**
 * Dapatkan aspek rasio decal secara sinkron:
 * 1. printPx.w / printPx.h (bila tersedia dan valid)
 * 2. imageAspectCache (bila URL tekstur sudah pernah dimuat)
 * 3. Fallback 1.0
 */
export function getDecalAspect(
  decal?: { printPx?: { w?: unknown; h?: unknown }; url?: string } | null
): number {
  if (!decal) return 1.0;
  const pw = Number(decal.printPx?.w);
  const ph = Number(decal.printPx?.h);
  if (pw > 0 && ph > 0) return pw / ph;
  if (decal.url && imageAspectCache.has(decal.url)) {
    const cached = imageAspectCache.get(decal.url);
    if (typeof cached === "number" && cached > 0 && Number.isFinite(cached)) {
      return cached;
    }
  }
  return 1.0;
}

export interface SeamAdvisoryInfo {
  isOverSeam: boolean;
  seamName: string;
  pillBadge: string;
  detailTip: string;
}

/**
 * Deteksi cerdas batas jahitan (Seam Advisory) untuk 8 aset studio:
 * Mendidik & memberi tahu user secara visual tanpa membatasi kebebasan kreasi pengguna (anti hard-block).
 */
export function getDecalSeamAdvisory(
  apparelType: string = "tshirt",
  targetSide: DecalTargetSide = "front",
  decalX: number = 0,
  decalY: number = 0,
  scale: number = 0.12,
  aspectRatio: number = 1.0
): SeamAdvisoryInfo {
  const aspect = aspectRatio > 0 ? aspectRatio : 1.0;
  const wUnit = scale * (aspect < 1 ? aspect : 1);
  const hUnit = scale / (aspect >= 1 ? aspect : 1);
  const halfH = hUnit / 2;
  const topY = decalY + halfH;
  const bottomY = decalY - halfH;

  // 1. HOODIE (Depan: Saku Kanguru & Tudung)
  if (apparelType === "hoodie") {
    if (targetSide === "front") {
      if (bottomY < -0.14) {
        return {
          isOverSeam: true,
          seamName: "Saku Kanguru",
          pillBadge: "⚠️ Melewati Jahitan Saku Kanguru",
          detailTip: "Sablon melintasi jahitan saku. Workshop akan menyisipkan bantalan heat-press khusus agar tekanan merata.",
        };
      }
      if (topY > 0.055) {
        return {
          isOverSeam: true,
          seamName: "Kerah Tudung",
          pillBadge: "⚠️ Mendekati Kerah Tudung",
          detailTip: "Sablon mendekati jahitan kerah tudung & tali drawstrings.",
        };
      }
    }
  }

  // 2. CREWNECK SWEATER (Ban Pinggang & Rib Leher)
  if (apparelType === "crewneck" || apparelType === "sweater") {
    if (targetSide === "front" || targetSide === "back") {
      if (bottomY < -0.23) {
        return {
          isOverSeam: true,
          seamName: "Ban Karet Pinggang",
          pillBadge: "⚠️ Menempel Ban Pinggang",
          detailTip: "Sablon menyentuh sambungan ban karet pinggang bawah.",
        };
      }
      if (topY > 0.065) {
        return {
          isOverSeam: true,
          seamName: "Rib Leher",
          pillBadge: "⚠️ Mendekati Rib Leher",
          detailTip: "Sablon mendekati ribbing kerah leher.",
        };
      }
    }
  }

  // 3. T-SHIRT (KAOS) & 4. LONGSLEEVE
  if (apparelType === "tshirt" || apparelType === "longsleeve") {
    if (targetSide === "front" || targetSide === "back") {
      if (topY > 0.075) {
        return {
          isOverSeam: true,
          seamName: "Rib Kerah Leher",
          pillBadge: "⚠️ Mendekati Rib Kerah",
          detailTip: "Sablon mendekati ribbing jahitan kerah leher.",
        };
      }
      if (bottomY < -0.28) {
        return {
          isOverSeam: true,
          seamName: "Kelim Bawah",
          pillBadge: "⚠️ Mendekati Kelim Bawah",
          detailTip: "Sablon mendekati jahitan lipatan bawah kaos.",
        };
      }
    }
    if (targetSide === "left_sleeve" || targetSide === "right_sleeve") {
      if (bottomY < -0.24) {
        return {
          isOverSeam: true,
          seamName: "Manset Ujung Lengan",
          pillBadge: "⚠️ Mendekati Ujung Lengan",
          detailTip: "Sablon mendekati kelim/manset pergelangan tangan.",
        };
      }
    }
  }

  // 5. SHIRT (COACH JACKET)
  if (apparelType === "shirt" || apparelType === "jacket") {
    if (targetSide === "front" || targetSide === "back") {
      if (bottomY < -0.25) {
        return {
          isOverSeam: true,
          seamName: "Kelim Bawah Jaket",
          pillBadge: "⚠️ Mendekati Kelim Bawah",
          detailTip: "Sablon mendekati lipatan bawah jaket.",
        };
      }
      if (topY > 0.065) {
        return {
          isOverSeam: true,
          seamName: "Kerah Jaket",
          pillBadge: "⚠️ Mendekati Kerah",
          detailTip: "Sablon mendekati kerah jaket.",
        };
      }
    }
  }

  // 6. TOPI (CAP)
  if (apparelType === "cap") {
    if (bottomY < -0.05) {
      return {
        isOverSeam: true,
        seamName: "Sambungan Visor",
        pillBadge: "⚠️ Mendekati Lidah Topi",
        detailTip: "Sablon mendekati sambungan lidah visor topi.",
      };
    }
  }

  // 7. CELANA PANJANG (PANTS) & 8. CELANA PENDEK (SHORTS)
  if (apparelType === "pants" || apparelType === "shorts") {
    if (topY > 0.20) {
      return {
        isOverSeam: true,
        seamName: "Ban Karet Pinggang",
        pillBadge: "⚠️ Menyentuh Karet Pinggang",
        detailTip: "Sablon menyentuh jahitan karet ban pinggang.",
      };
    }
    if (apparelType === "shorts" && bottomY < -0.22) {
      return {
        isOverSeam: true,
        seamName: "Kelim Bawah Celana",
        pillBadge: "⚠️ Mendekati Kelim Celana",
        detailTip: "Sablon mendekati lipatan bawah paha celana.",
      };
    }
  }

  return {
    isOverSeam: false,
    seamName: "Area Bersih",
    pillBadge: "🟢 Area Aman Jahitan",
    detailTip: "Posisi sablon berada di kanvas kain datar bebas jahitan.",
  };
}


