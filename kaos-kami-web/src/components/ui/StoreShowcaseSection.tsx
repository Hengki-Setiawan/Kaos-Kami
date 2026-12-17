"use client";

import React, { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { ShoppingBag, Eye, ArrowRight, X, Check, ShieldCheck, Truck, RotateCw, Sparkles, AlertCircle, Shirt, ExternalLink } from "lucide-react";
import { useCartStore } from "@/store/useCartStore";
import { APPAREL_CATALOG, type ApparelType } from "@/lib/constants";
import { isSafeImageUrl } from "@/lib/safeUrl";
import { Z_CLASS_MODAL } from "@/lib/zIndex";
import { ProductDetailModal, type ProductModalData } from "@/components/commerce/ProductDetailModal";

const Showcase3DOrbitViewer = dynamic(
  () => import("@/components/3d/Showcase3DOrbitViewer").then((m) => m.Showcase3DOrbitViewer),
  {
    ssr: false,
    loading: () => (
      <div className="w-full aspect-[4/5] min-h-[420px] md:min-h-[500px] bg-gradient-to-b from-[#18181b] via-[#101014] to-[#09090b] border border-border-subtle rounded-2xl flex flex-col items-center justify-center font-mono text-xs text-text-muted gap-2 animate-pulse">
        <RotateCw size={24} className="animate-spin text-brand-accent" />
        <span>Memuat Model 3D Interaktif...</span>
      </div>
    ),
  }
);

export interface ShowcaseSizeOption {
  size: string;
  priceIdr: number;
  stockQty: number;
  variantId: string;
  sku?: string;
}

interface ShowcaseProduct {
  id: string;
  name: string;
  colorHex: string;
  colorName: string;
  size: string;
  priceIdr: number;
  stockQty: number;
  image: string;
  apparelSlug: ApparelType;
  description?: string;
  sizes: ShowcaseSizeOption[];
  frontDecalUrl?: string | null;
  mockupSnapshotUrl?: string | null;
  shopeeUrl?: string | null;
}

const PRODUCT_IMAGE_MAP: Record<string, string> = {
  "cmtgx5tee000sush0grpi0mxp": "/products/coach-jacket-olive.jpg",
  "cmtgx5tab000qush0tyeaysce": "/products/hoodie-black.jpg",
  "cmtgx5thh000uush0930k82ml": "/products/hoodie-black.jpg",
  "cmtgx5t5b000oush0pgpjop1g": "/products/tshirt-orange-makassar.jpg",
  "cmtgx5t0q000mush0jv2muo0e": "/products/tshirt-white-ecru.jpg",
  "cmtgx5swk000kush0030f43il": "/products/tshirt-black.jpg",
  "cmtgx5tkk000wush019ak44op": "/products/crewneck-grey.jpg",
};

function getProductPhoto(id: string, apparelSlug: ApparelType, colorHex: string, rawImg?: string): string {
  // 1. Selalu utamakan foto asli produk jika ada (Cloudflare R2, URL publik, atau path lokal)
  if (rawImg && typeof rawImg === "string" && rawImg.trim().length > 0) {
    const trimmed = rawImg.trim();
    if (trimmed.startsWith("/") || isSafeImageUrl(trimmed)) {
      return trimmed;
    }
  }

  // 2. Fallback ID map produk bawaan seed
  if (PRODUCT_IMAGE_MAP[id]) return PRODUCT_IMAGE_MAP[id];

  // 3. Fallback warna / model jika produk belum memiliki foto unggahan
  const hex = (colorHex || "").toLowerCase();
  if (apparelSlug === "shirt") return "/products/coach-jacket-olive.jpg";
  if (apparelSlug === "hoodie") return "/products/hoodie-black.jpg";
  if (apparelSlug === "crewneck") return "/products/crewneck-grey.jpg";
  if (hex === "#efece6" || hex === "#ffffff" || hex === "#f7f5f0") return "/products/tshirt-white-ecru.jpg";
  if (hex === "#e65100") return "/products/tshirt-orange-makassar.jpg";
  if (hex === "#3b4435") return "/products/coach-jacket-olive.jpg";
  if (hex === "#9e9e9e" || hex === "#2a2b2e") return "/products/crewneck-grey.jpg";

  return "/products/tshirt-black.jpg";
}

function buildDefaultSizes(basePrice: number, baseStock: number, baseId: string): ShowcaseSizeOption[] {

  const sizes = ["S", "M", "L", "XL", "XXL"];
  return sizes.map((sz, idx) => {
    const delta = sz === "XL" ? 10000 : sz === "XXL" ? 20000 : 0;
    const stock = sz === "XXL" ? 0 : Math.max(5, baseStock - idx * 3);
    return {
      size: sz,
      priceIdr: basePrice + delta,
      stockQty: stock,
      variantId: `${baseId}-${sz.toLowerCase()}`,
      sku: `KK-${baseId.slice(0, 4).toUpperCase()}-${sz}`,
    };
  });
}

const DEFAULT_SHOWCASE: ShowcaseProduct[] = [
  {
    id: "cmtgx5tee000sush0grpi0mxp",
    name: "Coach Jacket Tactical - Hijau Olive",
    colorHex: "#3B4435",
    colorName: "Hijau Olive",
    size: "L",
    priceIdr: 320000,
    stockQty: 18,
    image: "/products/coach-jacket-olive.jpg",
    apparelSlug: "shirt",
    description: "Jaket coach kasual urban dengan material taslan water-repellent ringan dan furing katun nyaman. Dilengkapi kancing snap button tahan karat dan saku fungsional.",
    sizes: buildDefaultSizes(320000, 18, "cmtgx5tee000sush0grpi0mxp"),
  },
  {
    id: "cmtgx5tab000qush0tyeaysce",
    name: "Hoodie Boxy Fleece - Hitam",
    colorHex: "#121214",
    colorName: "Hitam",
    size: "XL",
    priceIdr: 285000,
    stockQty: 25,
    image: "/products/hoodie-black.jpg",
    apparelSlug: "hoodie",
    description: "Hoodie heavyweight katun fleece tebal 330gsm dengan kap ganda tegap. Hangat, lembut di dalam, dan tidak mudah berbulu. Potongan boxy streetwear modern.",
    sizes: buildDefaultSizes(285000, 25, "cmtgx5tab000qush0tyeaysce"),
  },
  {
    id: "cmtgx5t5b000oush0pgpjop1g",
    name: "Kaos Combed Grafis Makassar - Oranye",
    colorHex: "#E65100",
    colorName: "Oranye",
    size: "M",
    priceIdr: 195000,
    stockQty: 20,
    image: "/products/tshirt-orange-makassar.jpg",
    apparelSlug: "tshirt",
    description: "Rilisan grafis spesial edisi terbatas dengan warna oranye menyala khas Makassar. Sablon digital DTF premium presisi tinggi dengan tinta lentur yang tahan cuci berkali-kali.",
    sizes: buildDefaultSizes(195000, 20, "cmtgx5t5b000oush0pgpjop1g"),
    frontDecalUrl: "/brand/logo-white-clean.png",
  },
  {
    id: "cmtgx5t0q000mush0jv2muo0e",
    name: "Kaos Polos Combed 24s - Putih Ecru",
    colorHex: "#EFECE6",
    colorName: "Putih Ecru",
    size: "L",
    priceIdr: 129000,
    stockQty: 35,
    image: "/products/tshirt-white-ecru.jpg",
    apparelSlug: "tshirt",
    description: "Warna ecru alami katun tanpa pemutih kimia berlebih. Tekstur lembut dan adem dipakai seharian. Potongan drop-shoulder modern yang jatuh proporsional di badan.",
    sizes: buildDefaultSizes(129000, 35, "cmtgx5t0q000mush0jv2muo0e"),
  },
  {
    id: "cmtgx5swk000kush0030f43il",
    name: "Kaos Polos Combed 24s - Hitam",
    colorHex: "#121214",
    colorName: "Hitam",
    size: "L",
    priceIdr: 129000,
    stockQty: 48,
    image: "/products/tshirt-black.jpg",
    apparelSlug: "tshirt",
    description: "Kaos streetwear potongan boxy tegap dengan katun combed 24s berkarakter pekat. Sejuk untuk iklim tropis Makassar dengan jahitan rantai rapi dan rib kerah tebal tahan melar.",
    sizes: buildDefaultSizes(129000, 48, "cmtgx5swk000kush0030f43il"),
  },
  {
    id: "cmtgx5tkk000wush019ak44op",
    name: "Crewneck Fleece Classic - Abu Misty",
    colorHex: "#9E9E9E",
    colorName: "Abu Misty",
    size: "L",
    priceIdr: 245000,
    stockQty: 30,
    image: "/products/crewneck-grey.jpg",
    apparelSlug: "crewneck",
    description: "Sweater crewneck fleece katun berserat abu misty premium. Rib elastis di leher, ujung lengan, dan pinggang tidak mudah melar setelah dicuci berkali-kali.",
    sizes: buildDefaultSizes(245000, 30, "cmtgx5tkk000wush019ak44op"),
  },
];

import { useCmsContent } from "@/hooks/useCmsContent";

export const StoreShowcaseSection: React.FC = () => {
  const cms = useCmsContent();
  const [products, setProducts] = useState<ShowcaseProduct[]>(DEFAULT_SHOWCASE);
  const [totalCount, setTotalCount] = useState<number>(DEFAULT_SHOWCASE.length);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  // Product Detail Modal State
  const [activeModalProduct, setActiveModalProduct] = useState<ShowcaseProduct | null>(null);
  const [viewMode, setViewMode] = useState<"3d" | "photo">("photo");
  const [selectedSize, setSelectedSize] = useState<string>("L");
  const [quantity, setQuantity] = useState<number>(1);
  const [modalAdded, setModalAdded] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const filteredProducts = products.filter((p) => {
    if (selectedCategory === "all") return true;
    if (selectedCategory === "tshirt") return p.apparelSlug === "tshirt" || p.apparelSlug === "longsleeve";
    if (selectedCategory === "hoodie") return p.apparelSlug === "hoodie" || p.apparelSlug === "crewneck";
    if (selectedCategory === "shirt") return p.apparelSlug === "shirt";
    if (selectedCategory === "accessory")
      return p.apparelSlug === "cap" || p.apparelSlug === "pants" || p.apparelSlug === "shorts";
    return true;
  });

  // ── Swatch warna interaktif per kartu (state lokal): varian 1 nama dasar
  // digabung jadi 1 kartu; klik lingkaran → ganti varian tampil (foto, warna,
  // harga, stok). Tampilan saja — fetch katalog & cart store TAK diubah. ──
  const baseKeyOf = (name: string) =>
    name.replace(/\s*-\s*[^-]+$/, "").trim().toLowerCase();
  const groupedProducts = React.useMemo(() => {
    const map = new Map<string, ShowcaseProduct[]>();
    for (const p of filteredProducts) {
      const k = baseKeyOf(p.name);
      const arr = map.get(k) || [];
      arr.push(p);
      map.set(k, arr);
    }
    return [...map.entries()];
  }, [filteredProducts]);
  // key = baseKey, value = id varian tampil. Belum diklik → varian pertama.
  const [swatchSel, setSwatchSel] = useState<Record<string, string>>({});

  // Scroll Container Refs & Focus Management
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);
  // ── Seamless Infinite Marquee Items ──
  const marqueeItems = React.useMemo(() => {
    if (groupedProducts.length === 0) return [];
    let base = [...groupedProducts];
    while (base.length < 8) {
      base = [...base, ...groupedProducts];
    }
    // Duplikasi 2x agar transform translateX(-50%) looping mulus tanpa cela
    return [...base, ...base];
  }, [groupedProducts]);

  // Durasi animasi proporsional terhadap jumlah item (sekitar 5.5 detik per item dasar)
  const marqueeDuration = Math.max(35, (groupedProducts.length || 5) * 5.5);

  const addItem = useCartStore((s) => s.addItem);
  const openCart = useCartStore((s) => s.openCart);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Kunci scroll halaman belakang (html & body) saat modal detail aktif
  // dan nonaktifkan Lenis (Smooth Scroll) agar tidak membajak event mouse wheel
  useEffect(() => {
    if (activeModalProduct) {
      const origHtml = document.documentElement.style.overflow;
      const origBody = document.body.style.overflow;
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";

      // Hentikan Lenis background smooth scroll seketika
      if (typeof window !== "undefined" && (window as any).__lenis) {
        try {
          (window as any).__lenis.stop?.();
        } catch {}
      }

      // Alihkan fokus ke scroll body secara otomatis agar mouse wheel & keyboard langsung aktif di pop-up
      const timer = setTimeout(() => {
        scrollBodyRef.current?.focus({ preventScroll: true });
      }, 50);

      return () => {
        clearTimeout(timer);
        document.documentElement.style.overflow = origHtml;
        document.body.style.overflow = origBody;
        // Hidupkan kembali Lenis setelah modal ditutup
        if (typeof window !== "undefined" && (window as any).__lenis) {
          try {
            (window as any).__lenis.start?.();
          } catch {}
        }
      };
    }
  }, [activeModalProduct]);

  // Delegasikan event wheel dari seluruh area pop-up (termasuk header & padding) ke scroll body
  const handleModalWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!scrollBodyRef.current) return;
    const target = e.target as Node;
    // Jika scroll wheel terjadi di header, margin, atau visual sticky, teruskan delta ke scrollBody
    if (!scrollBodyRef.current.contains(target)) {
      scrollBodyRef.current.scrollTop += e.deltaY;
    }
  };

  // Tombol Escape menutup modal secara instan
  useEffect(() => {
    if (!activeModalProduct) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDetailModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeModalProduct]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    (async () => {
      try {
        const res = await fetch("/api/catalog/variants", {
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => null);
        clearTimeout(t);
        if (res.ok && data?.success && Array.isArray(data.variants) && data.variants.length > 0) {
          // Kelompokkan varian berdasarkan nama + colorHex agar di etalase pembeli tampil 1 kartu per produk
          // yang menampung seluruh matriks ukuran S, M, L, XL, XXL (standar Shopee / Tokopedia).
          const seenGroupKeys = new Set<string>();
          const uniqueProducts: ShowcaseProduct[] = [];

          for (const v of data.variants) {
            const rawSlug = String(v.category?.slug || "").trim().toLowerCase();
            const apparelSlug: ApparelType = (Object.keys(APPAREL_CATALOG) as ApparelType[]).includes(rawSlug as ApparelType)
              ? (rawSlug as ApparelType)
              : rawSlug === "jacket"
              ? "shirt"
              : "tshirt";

            const cleanName = (v.name || "")
              .replace(/\s*\((?:S|M|L|XL|XXL|XXXL|3XL|All\s*Size|\d+)\)\s*$/i, "")
              .trim();
            const groupKey = `${cleanName.toLowerCase()}__${(v.colorHex || "").toLowerCase()}__${apparelSlug}`;
            if (seenGroupKeys.has(groupKey)) continue;
            seenGroupKeys.add(groupKey);

            const rawImg = Array.isArray(v.images) && v.images[0] ? v.images[0] : undefined;
            const finalImg = getProductPhoto(v.id, apparelSlug, v.colorHex, rawImg);

            // Varian sizes yang sudah diperkaya dari API
            const sizes: ShowcaseSizeOption[] = Array.isArray(v.sizes) && v.sizes.length > 0
              ? v.sizes.map((s: any) => ({
                  size: s.size,
                  priceIdr: Number(s.priceIdr),
                  stockQty: Number(s.stockQty),
                  variantId: s.variantId || s.id || v.id,
                  sku: s.sku,
                }))
              : buildDefaultSizes(Number(v.priceIdr) || 129000, Number(v.stockQty) || 20, v.id);

            const totalStock = sizes.reduce((sum, s) => sum + (s.stockQty || 0), 0);
            const defaultOpt = sizes.find((s) => s.size === "L" && s.stockQty > 0) || sizes.find((s) => s.stockQty > 0) || sizes[0];

            const defaultDescBySlug: Record<string, string> = {
              hoodie: "Hoodie potongan boxy oversize berbahan Cotton Fleece 330 GSM yang tebal dan lembut dengan sablon DTF.",
              shirt: "Jaket coach berbahan Micro Taslan tahan angin dengan furing sejuk, kancing snap, dan sablon DTF.",
              crewneck: "Crewneck relaxed fit berbahan French Terry 320 GSM yang sejuk dengan rib katun elastis serta sablon DTF.",
              longsleeve: "Kaos lengan panjang berbahan 100% Katun Combed 24s yang sejuk dengan manset rib elastis.",
            };

            uniqueProducts.push({
              id: v.id,
              name: cleanName || v.name || "Produk Kaos Kami",
              colorHex: v.colorHex || "#121214",
              colorName: v.colorName || "Varian",
              size: defaultOpt?.size || v.size || "L",
              priceIdr: defaultOpt?.priceIdr || Number(v.priceIdr) || 129000,
              stockQty: totalStock,
              image: finalImg,
              apparelSlug,
              description:
                v.category?.description ||
                defaultDescBySlug[apparelSlug] ||
                "Koleksi pakaian jadi Kaos Kami dengan bahan katun combed 24s yang sejuk, potongan tegap, dan sablon DTF presisi.",
              sizes,
              frontDecalUrl:
                v.mockup3D?.frontDecalUrl ||
                (finalImg && !finalImg.startsWith("/products/") ? finalImg : null),
              mockupSnapshotUrl: v.mockup3D?.mockupSnapshotUrl || null,
              shopeeUrl: v.shopeeUrl || null,
            });
          }

          setTotalCount(data.variants.length);
          // Di etalase beranda, tampilkan hingga 12 koleksi kurasi utama (termasuk seluruh rilisan Shopee)
          setProducts(uniqueProducts.slice(0, 12));
        }
      } catch {
        clearTimeout(t);
      }
    })();
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, []);

  const openDetailModal = (product: ShowcaseProduct, defaultMode: "3d" | "photo" = "photo") => {
    setActiveModalProduct(product);
    // Pilih ukuran yang ready stock terlebih dahulu jika ada
    const inStockSize = product.sizes?.find((s) => s.stockQty > 0)?.size;
    setSelectedSize(inStockSize || product.sizes?.[0]?.size || product.size || "L");
    setQuantity(1);
    setModalAdded(false);
    setViewMode(defaultMode);
  };

  const closeDetailModal = () => {
    setActiveModalProduct(null);
    setModalAdded(false);
  };

  const handleModalAddToCart = (directCheckout = false) => {
    if (!activeModalProduct) return;
    const activeOpt = activeModalProduct.sizes?.find((s) => s.size === selectedSize) || {
      size: selectedSize,
      priceIdr: activeModalProduct.priceIdr,
      stockQty: activeModalProduct.stockQty,
      variantId: activeModalProduct.id,
    };
    if (activeOpt.stockQty <= 0) return;

    for (let i = 0; i < quantity; i++) {
      addItem({
        id: `${activeOpt.variantId}`,
        name: activeModalProduct.name,
        priceIdr: activeOpt.priceIdr,
        size: activeOpt.size,
        colorName: activeModalProduct.colorName,
        colorHex: activeModalProduct.colorHex,
        image: activeModalProduct.image,
        apparelSlug: activeModalProduct.apparelSlug,
        productVariantId: activeOpt.variantId,
        stockQty: activeOpt.stockQty,
      });
    }
    setModalAdded(true);
    setTimeout(() => {
      setModalAdded(false);
      closeDetailModal();
      openCart();
    }, directCheckout ? 200 : 400);
  };

  return (
    <section id="etalase" className="relative z-20 bg-canvas px-6 md:px-12 py-24 scroll-mt-24">
      <div className="max-w-7xl mx-auto space-y-10">
        {/* Section Header (Minimalist & Premium Streetwear) */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-6 pb-4 border-b border-border-subtle/60">
          <div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-sans font-extrabold uppercase text-text-primary">
              {cms.showcaseTitle || "KOLEKSI SIAP PAKAI"}
            </h2>
            <p className="font-sans text-xs sm:text-sm text-text-muted mt-1.5 max-w-xl leading-relaxed">
              {cms.showcaseSubtitle || "Katalog pakaian distro siap kirim tanpa harus desain sendiri."}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center space-x-2 font-sans text-xs font-bold text-brand-accent hover:underline uppercase tracking-wider whitespace-nowrap shrink-0 py-2.5 px-5 rounded-full border border-brand-accent/30 bg-brand-accent/10 hover:bg-brand-accent/20 transition-[color,background-color,border-color,opacity,transform,box-shadow] shadow-sm shadow-brand-accent/15 active:scale-95"
            >
              <span>SEMUA KOLEKSI ({groupedProducts.length})</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>

        {/* Category Filter Pills (Frameless Segmented Control) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: "all", label: "Semua" },
            { id: "tshirt", label: "Kaos Combed 24s" },
            { id: "hoodie", label: "Hoodie & Sweater" },
            { id: "shirt", label: "Coach Jacket" },
            { id: "accessory", label: "Aksesori" },
          ].map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 rounded-full text-xs font-sans font-bold whitespace-nowrap transition-[color,background-color,border-color,opacity,transform,box-shadow] border ${
                  isActive
                    ? "bg-brand-accent text-canvas border-brand-accent shadow-[0_2px_12px_rgba(37,99,235,0.35)]"
                    : "bg-surface/80 dark:bg-white/5 text-text-muted border-border-subtle/80 hover:text-text-primary hover:border-brand-accent/40"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* ─── CONTINUOUS INFINITE CONVEYOR RACK (60FPS HARDWARE ACCELERATED) ─── */}
        {groupedProducts.length > 0 ? (
          <div className="relative w-full overflow-hidden select-none py-3 -mx-2 px-2">
            {/* Subtle Gradient Vignette on Left & Right Edges for High-End Depth */}
            <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-8 sm:w-16 bg-gradient-to-r from-canvas via-canvas/80 to-transparent z-10" />
            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 sm:w-16 bg-gradient-to-l from-canvas via-canvas/80 to-transparent z-10" />

            <div
              className="animate-marquee-continuous flex items-stretch gap-4 sm:gap-5"
              style={{ animationDuration: `${marqueeDuration}s` }}
            >
              {marqueeItems.map(([gkey, variants], idx) => {
                const p = variants.find((v) => v.id === swatchSel[gkey]) || variants[0]!;
                return (
                  <div
                    key={`${gkey}-${idx}`}
                    className="w-[210px] sm:w-[230px] md:w-[245px] shrink-0 group relative rounded-2xl sm:rounded-3xl bg-surface/80 dark:bg-black/40 backdrop-blur-xl border border-border-subtle/80 dark:border-white/10 hover:border-brand-accent/50 transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-300 flex flex-col justify-between overflow-hidden shadow-xs hover:shadow-xl hover:-translate-y-1 cursor-pointer"
                    onClick={() => openDetailModal(p, "photo")}
                  >
                    {/* Product Visual Mockup */}
                    <div className="relative aspect-[4/5] max-h-[250px] overflow-hidden bg-surface">
                      <Image
                        src={p.image}
                        alt={p.name}
                        width={600}
                        height={750}
                        sizes="(max-width: 640px) 260px, 300px"
                        className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                        priority={idx < 4}
                        loading={idx < 4 ? undefined : "lazy"}
                        unoptimized={true}
                        onError={(e) => {
                          const t = e.target as HTMLImageElement;
                          const fallback = p.image || "/products/tshirt-black.jpg";
                          if (!t.src.endsWith(fallback)) t.src = fallback;
                        }}
                      />

                      {/* Hover Quick-View Hint */}
                      <div className="absolute inset-0 bg-canvas/30 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <span className="py-1.5 px-3.5 rounded-full bg-canvas/90 text-text-primary font-bold text-[10px] border border-border-subtle flex items-center gap-1.5 shadow-lg">
                          <Eye size={12} className="text-brand-accent" />
                          <span>FOTO &amp; DETAIL</span>
                        </span>
                      </div>
                    </div>

                    {/* Product Meta Info */}
                    <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between space-y-2">
                      <div>
                        <span className="text-[9px] tracking-wider text-text-muted uppercase block mb-0.5">
                          {`#0${(idx % groupedProducts.length) + 1} · ${
                            p.apparelSlug === "shirt"
                              ? "JAKET COACH"
                              : p.apparelSlug === "hoodie"
                              ? "HOODIE"
                              : p.apparelSlug === "crewneck"
                              ? "CREWNECK"
                              : p.apparelSlug === "longsleeve"
                              ? "KAOS PANJANG"
                              : "KAOS COMBED"
                          }`}
                        </span>
                        <h3 className="font-sans font-semibold text-xs sm:text-sm text-text-primary line-clamp-1 leading-snug group-hover:text-brand-accent transition-colors">
                          {p.name}
                        </h3>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold text-brand-accent">
                            Rp {Number(p.priceIdr).toLocaleString("id-ID")}
                          </span>
                          {p.shopeeUrl && (
                            <a
                              href={p.shopeeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EE4D2D]/12 text-[#EE4D2D] hover:bg-[#EE4D2D] hover:text-white text-[9px] font-bold transition-colors"
                              title="Beli di Shopee Official Kaos Kami"
                            >
                              <span>Shopee</span>
                              <ExternalLink size={9} />
                            </a>
                          )}
                        </div>
                        {/* Swatch warna: klik lingkaran → ganti varian tampil */}
                        {variants.length > 1 && (
                          <div
                            className="mt-2 flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                            role="group"
                            aria-label={`Pilihan warna ${p.name}`}
                          >
                            <span className="text-[10px] text-text-muted mr-0.5">Warna:</span>
                            {variants.map((v) => {
                              const aktif = v.id === p.id;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => setSwatchSel((s) => ({ ...s, [gkey]: v.id }))}
                                  title={v.colorName}
                                  aria-label={`Tampilkan varian ${v.colorName}`}
                                  aria-pressed={aktif}
                                  className={`w-5 h-5 rounded-full border-2 transition-[color,background-color,border-color,opacity,transform,box-shadow] ${
                                    aktif
                                      ? "border-brand-accent ring-2 ring-brand-accent/30 scale-110"
                                      : "border-border-subtle hover:border-brand-accent/60 hover:scale-105"
                                  }`}
                                  style={{ backgroundColor: v.colorHex }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Direct Action Buttons */}
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border-subtle text-xs" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => openDetailModal(p, "3d")}
                          className="min-h-[36px] py-1.5 px-2 rounded-xl bg-surface border border-border-subtle text-text-primary font-bold hover:border-brand-accent hover:text-brand-accent transition-colors flex items-center justify-center space-x-1.5 min-w-0"
                          title="Pratinjau produk dalam mode 3D"
                        >
                          <Eye size={12} className="shrink-0 text-brand-accent" />
                          <span className="truncate text-[10px] sm:text-[11px]">3D VIEW</span>
                        </button>

                        <button
                          onClick={() => openDetailModal(p, "photo")}
                          disabled={p.stockQty <= 0}
                          className="min-h-[36px] py-1.5 px-2 rounded-xl bg-brand-accent text-white font-bold hover:brightness-110 transition-[filter] flex items-center justify-center space-x-1 disabled:opacity-40 min-w-0 shadow-sm"
                          title="Pilih ukuran dan beli produk"
                        >
                          <ShoppingBag size={12} className="shrink-0" />
                          <span className="truncate text-[10px] sm:text-[11px]">
                            {p.stockQty <= 0 ? "HABIS" : "DETAIL & BELI"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="w-full p-8 text-center rounded-2xl bg-surface border border-border-subtle space-y-2">
            <p className="font-sans text-sm font-semibold text-text-primary">
              Belum ada produk ready stock pada kategori ini
            </p>
            <button
              onClick={() => setSelectedCategory("all")}
              className="font-sans text-xs font-bold text-brand-accent hover:underline uppercase tracking-wider"
            >
              Tampilkan Semua Produk
            </button>
          </div>
        )}
      </div>

      {/* ─── SHARED UNIFIED PRODUCT DETAIL & 3D MODAL ─── */}
      <ProductDetailModal
        product={
          activeModalProduct
            ? ({
                id: activeModalProduct.id,
                name: activeModalProduct.name,
                colorHex: activeModalProduct.colorHex,
                colorName: activeModalProduct.colorName,
                size: activeModalProduct.size,
                priceIdr: activeModalProduct.priceIdr,
                stockQty: activeModalProduct.stockQty,
                images: [activeModalProduct.image],
                apparelSlug: activeModalProduct.apparelSlug,
                description: activeModalProduct.description,
                sizes: activeModalProduct.sizes,
                frontDecalUrl: activeModalProduct.frontDecalUrl,
                shopeeUrl: activeModalProduct.shopeeUrl,
              } satisfies ProductModalData)
            : null
        }
        initialMode={viewMode}
        onClose={closeDetailModal}
        onAddToCart={({ product, size, quantity: qty, variantId, priceIdr }) => {
          addItem({
            id: variantId,
            name: product.name,
            priceIdr,
            size,
            colorName: product.colorName,
            colorHex: product.colorHex,
            image: product.images[0] || "/products/tshirt-black.jpg",
            apparelSlug: product.apparelSlug,
            productVariantId: variantId,
            stockQty: product.stockQty,
            quantity: qty,
          });
          return true;
        }}
      />
    </section>
  );
};
