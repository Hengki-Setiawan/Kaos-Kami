"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { Navbar } from "@/components/ui/Navbar";
import { Footer } from "@/components/ui/Footer";
import { useCartStore } from "@/store/useCartStore";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useShallow } from "zustand/shallow";
import { APPAREL_CATALOG, type ApparelType } from "@/lib/constants";
import { ProductDetailModal, type ProductModalData } from "@/components/commerce/ProductDetailModal";
import {
  ShoppingBag,
  Filter,
  Search,
  Box,
  Eye,
  Check,
  X,
  Sparkles,
  ArrowRight,
  Minus,
  Plus,
  Shirt,
  SlidersHorizontal,
  ExternalLink,
} from "lucide-react";

// Lazy-load 3D Orbit Viewer (Cloudflare Rule 6: Worker lean < 1.2MB, zero SSR Three.js)
const Showcase3DOrbitViewer = dynamic(
  () => import("@/components/3d/Showcase3DOrbitViewer").then((m) => m.Showcase3DOrbitViewer),
  { ssr: false }
);

interface ProductSizeOption {
  size: string;
  priceIdr: number;
  stockQty: number;
  variantId?: string;
  sku?: string;
}

interface ProductVariantItem {
  id: string;
  name: string;
  priceIdr: number;
  colorName: string;
  colorHex: string;
  size: string;
  stockQty: number;
  images: string[];
  isPreDesigned: boolean;
  tagline?: string;
  description?: string;
  shopeeUrl?: string | null;
  sizes?: ProductSizeOption[];
  mockup3D?: {
    frontDecalUrl?: string;
    backDecalUrl?: string;
  };
  category?: {
    slug: string;
    name: string;
    weightGsm?: string;
  };
}

const APPAREL_SLUG_ALIASES: Record<string, ApparelType> = {
  jacket: "shirt",
  shirt: "shirt",
};

// Helper deskripsi bahan dinamis akurat sesuai jenis pakaian (bukan hardcode Combed 24s untuk hoodie!)
function getApparelSpecs(slug: string) {
  switch (slug) {
    case "hoodie":
      return {
        fabric: "Cotton Fleece 330 GSM",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Boxy Oversize Drop-Shoulder",
      };
    case "shirt":
      return {
        fabric: "Micro Taslan + Furing",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Coach Jacket dengan Kancing Snap",
      };
    case "crewneck":
      return {
        fabric: "French Terry 320 GSM",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Relaxed Cut dengan Rib Katun",
      };
    case "longsleeve":
      return {
        fabric: "Katun Combed 24s (190 GSM)",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Lengan Panjang Rib Elastis",
      };
    default:
      return {
        fabric: "Katun Combed 24s (190 GSM)",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Jahitan Rantai Pundak & Overdeck",
      };
  }
}

export function CatalogClient() {
  const [products, setProducts] = useState<ProductVariantItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Search & Filter state (inisialisasi "ALL" identik SSR & CSR agar bebas hydration mismatch #418, lalu baca ?cat= di useEffect)
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const [selectedSizeFilter, setSelectedSizeFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<"default" | "price-asc" | "price-desc" | "stock-desc">("default");
  const [urlHydrated, setUrlHydrated] = useState(false);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get("q")?.trim();
    const size = sp.get("size")?.trim().toUpperCase();
    const cat = sp.get("cat")?.trim().toLowerCase();
    if (q) setSearchQuery(q);
    if (size && ["S", "M", "L", "XL", "XXL", "XXXL", "XXXXL"].includes(size)) {
      setSelectedSizeFilter(size);
    }
    if (cat) {
      const map: Record<string, string> = {
        kaos: "KAOS",
        tee: "KAOS",
        tshirt: "KAOS",
        longsleeve: "KAOS",
        hoodie: "HOODIE",
        crewneck: "HOODIE",
        sweater: "HOODIE",
        kemeja: "JAKET",
        jacket: "JAKET",
        jaket: "JAKET",
        topi: "AKSESORI",
        cap: "AKSESORI",
        aksesoris: "AKSESORI",
        aksesori: "AKSESORI",
      };
      setSelectedCategory(map[cat] || cat.toUpperCase());
    }
    setUrlHydrated(true);
  }, []);

  useEffect(() => {
    if (!urlHydrated || typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (searchQuery.trim()) sp.set("q", searchQuery.trim());
    else sp.delete("q");
    if (selectedCategory !== "ALL") sp.set("cat", selectedCategory.toLowerCase());
    else sp.delete("cat");
    if (selectedSizeFilter !== "ALL") sp.set("size", selectedSizeFilter);
    else sp.delete("size");
    const qs = sp.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    window.history.replaceState(null, "", nextUrl);
  }, [urlHydrated, searchQuery, selectedCategory, selectedSizeFilter]);

  // Per-card selected size state
  const [cardSelectedSizes, setCardSelectedSizes] = useState<Record<string, string>>({});
  // Feedback animasi sukses add-to-cart per card
  const [addedCardId, setAddedCardId] = useState<string | null>(null);

  // Quick View / 3D Detail Modal state
  const [quickViewProduct, setQuickViewProduct] = useState<ProductVariantItem | null>(null);
  const [modalMode, setModalMode] = useState<"photo" | "3d">("photo");
  const [modalSize, setModalSize] = useState<string>("L");
  const [modalQty, setModalQty] = useState<number>(1);
  const [modalAdded, setModalAdded] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState<number>(0);
  const modalScrollRef = useRef<HTMLDivElement>(null);

  const addItem = useCartStore((s) => s.addItem);
  const openCart = useCartStore((s) => s.openCart);

  const { setActiveApparel, setSelectedColor, setSelectedSize, setViewMode } = useConfiguratorStore(
    useShallow((s) => ({
      setActiveApparel: s.setActiveApparel,
      setSelectedColor: s.setSelectedColor,
      setSelectedSize: s.setSelectedSize,
      setViewMode: s.setViewMode,
    }))
  );

  useEffect(() => {
    async function fetchProducts() {
      try {
        const res = await fetch("/api/catalog/variants");
        const data = await res.json().catch(() => null);
        if (res.ok && data?.success && Array.isArray(data.variants)) {
          setProducts(data.variants);
        } else {
          setFetchError(data?.error || `Server katalog bermasalah (HTTP ${res.status}). Coba muat ulang.`);
        }
      } catch (err) {
        console.error("Gagal mengambil data produk katalog:", err);
        setFetchError("Koneksi ke server putus. Periksa internet lalu muat ulang.");
      } finally {
        setIsLoading(false);
      }
    }
    fetchProducts();
  }, []);

  // Lock scroll background saat Quick View Modal terbuka & hentikan Lenis agar tidak membajak mouse wheel
  useEffect(() => {
    if (!quickViewProduct) return;
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Hentikan Lenis smooth scroll seketika saat popup terbuka
    if (typeof window !== "undefined" && (window as any).__lenis) {
      try {
        (window as any).__lenis.stop?.();
      } catch (err) {
        console.warn("[CatalogClient] Gagal stop Lenis:", err);
      }
    }

    return () => {
      document.body.style.overflow = origOverflow;
      // Aktifkan kembali Lenis setelah popup ditutup
      if (typeof window !== "undefined" && (window as any).__lenis) {
        try {
          (window as any).__lenis.start?.();
        } catch (err) {
          console.warn("[CatalogClient] Gagal start Lenis:", err);
        }
      }
    };
  }, [quickViewProduct]);

  // Normalisasi slug apparel
  const canonicalSlugOf = (p: ProductVariantItem): ApparelType => {
    const raw = (p.category?.slug || "").trim().toLowerCase();
    if ((Object.keys(APPAREL_CATALOG) as string[]).includes(raw)) return raw as ApparelType;
    return APPAREL_SLUG_ALIASES[raw] || "tshirt";
  };

  const matchesCategory = (p: ProductVariantItem): boolean => {
    if (selectedCategory === "ALL") return true;
    const slug = canonicalSlugOf(p);
    if (selectedCategory === "KAOS") return slug === "tshirt" || slug === "longsleeve";
    if (selectedCategory === "HOODIE") return slug === "hoodie" || slug === "crewneck";
    if (selectedCategory === "JAKET") return slug === "shirt";
    if (selectedCategory === "AKSESORI") return slug === "cap" || slug === "pants" || slug === "shorts";
    return true;
  };

  // Filter & Search & Sort pipeline
  const processedProducts = useMemo(() => {
    let result = products.filter((p) => {
      // 1. Category Filter
      if (!matchesCategory(p)) return false;

      // 2. Size Filter
      if (selectedSizeFilter !== "ALL") {
        const sizesArr = p.sizes;
        const hasSize = Array.isArray(sizesArr) && sizesArr.length > 0
          ? sizesArr.some((s) => s.size === selectedSizeFilter && (s.stockQty ?? 0) > 0)
          : p.size === selectedSizeFilter;
        if (!hasSize) return false;
      }

      // 3. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const nameMatch = (p.name || "").toLowerCase().includes(q);
        const colorMatch = (p.colorName || "").toLowerCase().includes(q);
        const catMatch = (p.category?.name || "").toLowerCase().includes(q);
        if (!nameMatch && !colorMatch && !catMatch) return false;
      }

      return true;
    });

    // 4. Sorting
    if (sortBy === "price-asc") {
      result.sort((a, b) => a.priceIdr - b.priceIdr);
    } else if (sortBy === "price-desc") {
      result.sort((a, b) => b.priceIdr - a.priceIdr);
    } else if (sortBy === "stock-desc") {
      result.sort((a, b) => (b.stockQty ?? 0) - (a.stockQty ?? 0));
    }

    return result;
  }, [products, selectedCategory, selectedSizeFilter, searchQuery, sortBy]);

  // Handler Beli Cepat dari Kartu
  const handleCardQuickBuy = (product: ProductVariantItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const chosenSize = cardSelectedSizes[product.id] || product.size || "L";
    
    // Cari varian size yang sesuai
    let matchedStock = product.stockQty ?? 0;
    let matchedVariantId = product.id;
    let matchedPrice = product.priceIdr;
    if (Array.isArray(product.sizes) && product.sizes.length > 0) {
      const found = product.sizes.find((s) => s.size === chosenSize);
      if (found) {
        matchedStock = found.stockQty;
        matchedVariantId = found.variantId || product.id;
        if (typeof found.priceIdr === "number" && Number.isFinite(found.priceIdr)) {
          matchedPrice = found.priceIdr;
        }
      }
    }

    if (matchedStock <= 0) {
      setNotice(`Stok ${product.name} (Ukuran ${chosenSize}) saat ini habis.`);
      return;
    }

    addItem({
      id: matchedVariantId,
      name: product.name,
      priceIdr: matchedPrice,
      size: chosenSize,
      colorName: product.colorName,
      colorHex: product.colorHex,
      image: (Array.isArray(product.images) && product.images[0]) || "/products/tshirt-orange-makassar.jpg",
      apparelSlug: canonicalSlugOf(product),
      productVariantId: matchedVariantId,
      stockQty: matchedStock,
      quantity: 1,
    });

    // Visual feedback
    setAddedCardId(product.id);
    setTimeout(() => setAddedCardId(null), 1400);

    // Buka cart drawer agar pembeli langsung melihat item masuk
    openCart();
  };

  // Design Term #20: Shared/View Transition ringan (0 KB JS) dengan fallback aman
  const withViewTransition = (fn: () => void) => {
    const doc = typeof document !== "undefined" ? (document as Document & { startViewTransition?: (cb: () => void) => void }) : null;
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (doc?.startViewTransition && !reduced) {
      doc.startViewTransition(fn);
    } else {
      fn();
    }
  };

  // Handler Buka Modal Quick View / Preview 3D
  const handleOpenQuickView = (product: ProductVariantItem, initialMode: "photo" | "3d" = "photo") => {
    const defaultSize = cardSelectedSizes[product.id] || product.size || "L";
    withViewTransition(() => {
      setQuickViewProduct(product);
      setModalMode(initialMode);
      setModalSize(defaultSize);
      setModalQty(1);
      setActivePhotoIndex(0);
      setModalAdded(false);
    });
  };

  // Handler Add to Cart dari dalam Modal Quick View
  const handleModalAddToCart = () => {
    if (!quickViewProduct) return;
    let matchedStock = quickViewProduct.stockQty ?? 0;
    let matchedVariantId = quickViewProduct.id;
    let matchedPrice = quickViewProduct.priceIdr;
    if (Array.isArray(quickViewProduct.sizes) && quickViewProduct.sizes.length > 0) {
      const found = quickViewProduct.sizes.find((s) => s.size === modalSize);
      if (found) {
        matchedStock = found.stockQty;
        matchedVariantId = found.variantId || quickViewProduct.id;
        if (typeof found.priceIdr === "number" && Number.isFinite(found.priceIdr)) {
          matchedPrice = found.priceIdr;
        }
      }
    }

    if (matchedStock <= 0) {
      setNotice(`Ukuran ${modalSize} sedang habis stok.`);
      return;
    }

    addItem({
      id: matchedVariantId,
      name: quickViewProduct.name,
      priceIdr: matchedPrice,
      size: modalSize,
      colorName: quickViewProduct.colorName,
      colorHex: quickViewProduct.colorHex,
      image: (Array.isArray(quickViewProduct.images) && quickViewProduct.images[0]) || "/products/tshirt-orange-makassar.jpg",
      apparelSlug: canonicalSlugOf(quickViewProduct),
      productVariantId: matchedVariantId,
      stockQty: matchedStock,
      quantity: modalQty,
    });

    setModalAdded(true);
    setQuickViewProduct(null);
    openCart();
  };

  // Handler Buka di Studio 3D Desain Penuh
  const handleOpenInStudio = (product: ProductVariantItem) => {
    const slug = canonicalSlugOf(product);
    setActiveApparel(slug);
    setSelectedColor(product.colorHex);
    setSelectedSize(cardSelectedSizes[product.id] || product.size || "L");
    setViewMode("studio");
  };

  // Reset semua filter
  const resetAllFilters = () => {
    setSearchQuery("");
    setSelectedCategory("ALL");
    setSelectedSizeFilter("ALL");
    setSortBy("default");
  };

  const isFilterActive = searchQuery !== "" || selectedCategory !== "ALL" || selectedSizeFilter !== "ALL" || sortBy !== "default";

  return (
    <div className="min-h-[100svh] bg-canvas bg-engineering-dots text-text-primary flex flex-col selection:bg-brand-accent selection:text-canvas">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 pt-20 sm:pt-24 pb-16 space-y-5">
        {/* Header Bersih & Ringkas — Pilihan 2 Streetwear Editorial */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-2 pb-4 border-b border-border-subtle">
          <div>
            <p className="text-xs font-semibold text-brand-accent tracking-wide uppercase mb-1">
              Katalog Siap Kirim
            </p>
            <h1 className="font-display font-bold text-2xl sm:text-3xl tracking-[-0.025em] uppercase text-text-primary">
              Koleksi Pakaian
            </h1>
          </div>

          <div className="text-right">
            <span className="font-sans text-xs text-text-muted tabular-nums">
              {processedProducts.length} produk tersedia
            </span>
          </div>
        </div>

        {/* Filter Bar: Clean, Minimal, Startup Tech Style */}
        <div className="space-y-2.5 bg-surface/50 border border-border-subtle p-2.5 sm:p-3 rounded-xl backdrop-blur-sm">
          {/* Baris 1: Search & Sortir */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama pakaian, oranye, hitam, hoodie..."
                className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-canvas border border-border-subtle text-xs text-text-primary placeholder:text-text-muted/60 focus:outline-none focus:border-brand-accent/60 transition-[color,background-color,border-color,opacity,transform,box-shadow] font-sans"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary p-0.5"
                  aria-label="Bersihkan pencarian"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="py-1.5 px-2.5 rounded-lg bg-canvas border border-border-subtle text-xs text-text-primary focus:outline-none focus:border-brand-accent font-sans font-medium"
                aria-label="Urutkan produk"
              >
                <option value="default">Rekomendasi</option>
                <option value="price-asc">Harga: Termurah</option>
                <option value="price-desc">Harga: Termahal</option>
                <option value="stock-desc">Stok Terbanyak</option>
              </select>

              {isFilterActive && (
                <button
                  onClick={resetAllFilters}
                  className="px-2 py-1 rounded-lg text-[11px] font-sans font-bold text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Baris 2: Kategori & Ukuran */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border-subtle/40 font-sans text-xs">
            {/* Kategori Pills */}
            <div className="flex items-center gap-1 overflow-x-auto max-w-full pb-0.5 scrollbar-none">
              {[
                { id: "ALL", label: "Semua" },
                { id: "KAOS", label: "Kaos" },
                { id: "HOODIE", label: "Hoodie" },
                { id: "JAKET", label: "Jaket" },
                { id: "AKSESORI", label: "Aksesori" },
              ].map((c) => (
                <button
                  key={c.id}
                  onClick={() => withViewTransition(() => setSelectedCategory(c.id))}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold active:scale-[0.97] transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 ${
                    selectedCategory === c.id
                      ? "bg-brand-accent text-canvas font-bold shadow-xs"
                      : "text-text-muted hover:text-text-primary hover:bg-surface"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Ukuran Filter */}
            <div className="flex items-center gap-1 shrink-0 ml-auto">
              <span className="text-[10px] font-mono text-text-muted mr-0.5">SIZE:</span>
              {["ALL", "S", "M", "L", "XL", "XXL"].map((sz) => (
                <button
                  key={sz}
                  onClick={() => withViewTransition(() => setSelectedSizeFilter(sz))}
                  className={`min-w-[24px] h-6 px-1 rounded text-[10px] font-mono font-bold active:scale-[0.96] transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] flex items-center justify-center ${
                    selectedSizeFilter === sz
                      ? "bg-brand-accent text-canvas"
                      : "text-text-muted hover:text-text-primary hover:bg-surface"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Global Notice Toast / Alert */}
        {notice && (
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 font-sans text-xs text-amber-700 dark:text-amber-300 flex justify-between items-center">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-amber-500/15" aria-label="Tutup pemberitahuan">
              <X size={14} />
            </button>
          </div>
        )}

        {/* Products Grid: 4 Kolom di Desktop (lg:grid-cols-4), Ramping, Kompak, Tanpa Badge Mengganggu */}
        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div key={i} className="rounded-xl bg-surface/60 border border-border-subtle overflow-hidden animate-pulse">
                <div className="aspect-[4/5] bg-black/10 dark:bg-white/10" />
                <div className="p-3 space-y-2">
                  <div className="h-2.5 rounded bg-black/10 dark:bg-white/10 w-2/3" />
                  <div className="h-4 rounded bg-black/10 dark:bg-white/10 w-1/2" />
                  <div className="h-8 rounded-lg bg-black/10 dark:bg-white/10 mt-2" />
                </div>
              </div>
            ))}
          </div>
        ) : fetchError ? (
          <div className="py-16 text-center font-sans text-xs text-rose-300 p-8 rounded-2xl bg-rose-500/5 border border-rose-500/20 space-y-3">
            <p className="font-bold text-sm">Katalog Belum Bisa Dimuat</p>
            <p className="text-text-muted max-w-md mx-auto">{fetchError}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2 rounded-xl bg-brand-accent text-canvas font-bold text-xs"
            >
              MUAT ULANG
            </button>
          </div>
        ) : processedProducts.length === 0 ? (
          <div className="py-16 text-center font-sans text-xs text-text-muted p-8 rounded-2xl bg-surface/50 border border-border-subtle space-y-3">
            <p className="text-sm font-semibold text-text-primary">Tidak Ada Produk yang Cocok</p>
            <p>Cobalah mengganti kata kunci pencarian atau reset filter kategori & ukuran Anda.</p>
            <button
              onClick={resetAllFilters}
              className="px-4 py-2 rounded-xl bg-surface border border-border-strong text-text-primary font-bold text-xs hover:border-brand-accent"
            >
              Reset Semua Filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5">
            {processedProducts.map((p, idx) => {
              const activeSize = cardSelectedSizes[p.id] || p.size || "L";
              const isAdded = addedCardId === p.id;
              const hasSizesArr = Array.isArray(p.sizes) && p.sizes.length > 0;
              const activeOpt = hasSizesArr ? p.sizes?.find((s) => s.size === activeSize) : undefined;
              const currentStock = activeOpt?.stockQty ?? p.stockQty ?? 0;
              const activePriceIdr = activeOpt?.priceIdr ?? p.priceIdr;
              const isOutOfStock = currentStock <= 0;

              return (
                <div
                  key={p.id}
                  onClick={() => handleOpenQuickView(p, "photo")}
                  className="group relative flex flex-col justify-between rounded-xl sm:rounded-2xl bg-surface/70 dark:bg-zinc-950/60 border border-border-subtle hover:border-brand-accent/50 shadow-xs hover:shadow-lg transition-[color,background-color,border-color,opacity,transform,box-shadow] duration-200 overflow-hidden cursor-pointer"
                >
                  {/* Foto Produk Murni & Bersih (Zero Clutter — Tanpa Badge 'PRODUK JADI') */}
                  <div className="relative aspect-[4/5] bg-surface overflow-hidden">
                    <Image
                      src={(Array.isArray(p.images) && p.images[0]) || "/products/tshirt-orange-makassar.jpg"}
                      alt={p.name}
                      width={500}
                      height={625}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                      priority={idx < 4}
                      loading={idx < 4 ? undefined : "lazy"}
                      unoptimized={true}
                      onError={(e) => {
                        const t = e.target as HTMLImageElement;
                        const fallback = "/products/tshirt-orange-makassar.jpg";
                        if (!t.src.endsWith(fallback)) t.src = fallback;
                      }}
                    />

                    {/* Tag Stok Halus Hanya Jika Habis */}
                    {isOutOfStock && (
                      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center pointer-events-none">
                        <span className="px-2.5 py-1 rounded-md bg-rose-500 text-white font-sans text-[11px] font-semibold">
                          Stok Habis
                        </span>
                      </div>
                    )}

                    {/* Hover Quick View Pill */}
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/15 pointer-events-none">
                      <span className="px-3 py-1.5 rounded-full bg-surface/95 text-text-primary text-[11px] font-sans font-semibold flex items-center gap-1.5 shadow-md border border-border-subtle">
                        <Eye size={12} className="text-brand-accent" />
                        Lihat Detail &amp; 3D
                      </span>
                    </div>
                  </div>

                  {/* Body Kartu: Ramping, Elegan & Proporsional */}
                  <div className="p-3 sm:p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-sans font-semibold text-xs sm:text-[13px] text-text-primary group-hover:text-brand-accent transition-colors line-clamp-1 leading-snug">
                        {p.name}
                      </h3>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-sans tabular-nums font-bold text-text-primary">
                          Rp {activePriceIdr.toLocaleString("id-ID")}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-text-muted truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-border-strong shrink-0"
                            style={{ backgroundColor: p.colorHex }}
                          />
                          <span className="truncate">{p.colorName}</span>
                        </span>
                      </div>
                    </div>

                    {/* Selector Ukuran Ringkas (S, M, L, XL, XXL) */}
                    {hasSizesArr && (
                      <div
                        className="pt-1 flex items-center gap-1 overflow-x-auto scrollbar-none"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {p.sizes?.map((sz) => {
                          const isSelected = activeSize === sz.size;
                          const isAvail = (sz.stockQty ?? 0) > 0;
                          return (
                            <button
                              key={sz.size}
                              type="button"
                              onClick={() => {
                                setCardSelectedSizes((prev) => ({ ...prev, [p.id]: sz.size }));
                              }}
                              disabled={!isAvail}
                              className={`min-w-[22px] h-5 px-1 rounded text-[9px] font-mono font-bold transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? "bg-text-primary text-canvas font-black shadow-xs"
                                  : isAvail
                                  ? "bg-canvas border border-border-subtle text-text-muted hover:text-text-primary"
                                  : "text-text-muted/30 line-through"
                              }`}
                            >
                              {sz.size}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Baris Tombol Aksi 1 Baris: [+ KERANJANG] dan [3D] */}
                    <div
                      className="flex items-center gap-1.5 pt-1.5 border-t border-border-subtle/60"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Tombol Utama: + Keranjang */}
                      <button
                        type="button"
                        onClick={(e) => handleCardQuickBuy(p, e)}
                        disabled={isOutOfStock}
                        className={`flex-1 h-8 px-2 rounded-lg text-[10px] sm:text-[11px] font-sans font-bold uppercase transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center gap-1 active:scale-95 disabled:opacity-40 disabled:pointer-events-none ${
                          isAdded
                            ? "bg-emerald-500 text-white"
                            : "bg-brand-accent text-canvas hover:brightness-110 shadow-xs"
                        }`}
                        title="Masukkan ke keranjang"
                      >
                        {isAdded ? (
                          <>
                            <svg
                              viewBox="0 0 16 16"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="w-3 h-3 shrink-0"
                              aria-hidden="true"
                            >
                              <path d="M3.2 8.4 L6.4 11.6 L12.8 4.4" className="animate-check-draw" />
                            </svg>
                            <span>Masuk Keranjang</span>
                          </>
                        ) : isOutOfStock ? (
                          <span>Habis</span>
                        ) : (
                          <>
                            <ShoppingBag size={12} className="shrink-0" />
                            <span className="sm:hidden">+ Beli</span>
                            <span className="hidden sm:inline">+ Keranjang</span>
                          </>
                        )}
                      </button>

                      {/* Tombol Kedua: Preview 3D (Ikon Kubus 3D Kompak) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenQuickView(p, "3d");
                        }}
                        className="w-8 h-8 rounded-lg bg-canvas border border-border-subtle hover:border-brand-accent text-text-muted hover:text-brand-accent transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center shrink-0 active:scale-95"
                        title="Lihat model 3D baju ini berputar 360°"
                      >
                        <Box size={13} />
                      </button>

                      {/* Tombol Shopee (Direct Storefront Link) */}
                      {p.shopeeUrl && (
                        <a
                          href={p.shopeeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="w-8 sm:w-auto h-8 sm:px-2 rounded-lg bg-[#EE4D2D]/12 hover:bg-[#EE4D2D] text-[#EE4D2D] hover:text-white border border-[#EE4D2D]/30 transition-colors flex items-center justify-center gap-1 shrink-0 text-[10px] font-sans font-bold"
                          title="Beli produk ini langsung di toko resmi Shopee Kaos Kami"
                          aria-label="Beli di Shopee"
                        >
                          <span className="hidden sm:inline">Shopee</span>
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* SHARED UNIFIED PRODUCT DETAIL & 3D MODAL */}
      <ProductDetailModal
        product={
          quickViewProduct
            ? ({
                id: quickViewProduct.id,
                name: quickViewProduct.name,
                colorHex: quickViewProduct.colorHex,
                colorName: quickViewProduct.colorName,
                size: quickViewProduct.size,
                priceIdr: quickViewProduct.priceIdr,
                stockQty: quickViewProduct.stockQty,
                images:
                  Array.isArray(quickViewProduct.images) && quickViewProduct.images.length > 0
                    ? quickViewProduct.images
                    : ["/products/tshirt-orange-makassar.jpg"],
                apparelSlug: canonicalSlugOf(quickViewProduct),
                description: quickViewProduct.description,
                sizes: Array.isArray(quickViewProduct.sizes) ? quickViewProduct.sizes : [],
                frontDecalUrl:
                  quickViewProduct.mockup3D?.frontDecalUrl ||
                  (quickViewProduct.images?.[0] && !quickViewProduct.images[0].startsWith("/products/")
                    ? quickViewProduct.images[0]
                    : null),
                shopeeUrl: quickViewProduct.shopeeUrl || null,
              } satisfies ProductModalData)
            : null
        }
        initialMode={modalMode}
        onClose={() => setQuickViewProduct(null)}
        onOpenInStudio={() => handleOpenInStudio(quickViewProduct!)}
        onAddToCart={({ product, size, quantity, variantId, priceIdr }) => {
          addItem({
            id: variantId,
            name: product.name,
            priceIdr,
            size,
            colorName: product.colorName,
            colorHex: product.colorHex,
            image: product.images[0] || "/products/tshirt-orange-makassar.jpg",
            apparelSlug: product.apparelSlug,
            productVariantId: variantId,
            stockQty: product.stockQty,
            quantity,
          });
          return true;
        }}
      />

      <Footer />
    </div>
  );
}
