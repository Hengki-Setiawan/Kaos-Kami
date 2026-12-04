"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import {
  X,
  Eye,
  Box,
  Check,
  ShoppingBag,
  ArrowRight,
  Minus,
  Plus,
  Shirt,
  Truck,
  RotateCw,
  ExternalLink,
} from "lucide-react";
import type { ApparelType } from "@/lib/constants";

const Showcase3DOrbitViewer = dynamic(
  () => import("@/components/3d/Showcase3DOrbitViewer").then((m) => m.Showcase3DOrbitViewer),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[280px] bg-canvas flex flex-col items-center justify-center font-sans text-xs text-text-muted gap-2 animate-pulse">
        <RotateCw size={22} className="animate-spin text-brand-accent" />
        <span>Memuat Model 3D...</span>
      </div>
    ),
  }
);

export interface ProductModalSizeOption {
  size: string;
  priceIdr: number;
  stockQty: number;
  variantId?: string;
  sku?: string;
}

export interface ProductModalData {
  id: string;
  name: string;
  colorHex: string;
  colorName: string;
  size: string;
  priceIdr: number;
  stockQty: number;
  images: string[];
  apparelSlug: ApparelType;
  description?: string;
  sizes: ProductModalSizeOption[];
  frontDecalUrl?: string | null;
  shopeeUrl?: string | null;
}

function getApparelSpecs(slug: string) {
  switch (slug) {
    case "hoodie":
      return {
        label: "Hoodie Heavyweight",
        fabric: "Cotton Fleece 330 GSM",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Boxy Oversize Drop-Shoulder",
        description:
          "Hoodie potongan boxy oversize berbahan Cotton Fleece 330 GSM yang tebal dan lembut dengan sablon DTF.",
      };
    case "shirt":
      return {
        label: "Coach Jacket",
        fabric: "Micro Taslan + Furing",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Coach Jacket dengan Kancing Snap",
        description:
          "Jaket coach berbahan Micro Taslan tahan angin dengan furing sejuk, kancing snap, dan sablon DTF.",
      };
    case "crewneck":
      return {
        label: "Crewneck Sweater",
        fabric: "French Terry 320 GSM",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Relaxed Cut dengan Rib Katun",
        description:
          "Crewneck potongan relaxed berbahan French Terry 320 GSM yang sejuk dengan rib katun elastis dan sablon DTF.",
      };
    case "longsleeve":
      return {
        label: "Kaos Lengan Panjang",
        fabric: "Katun Combed 24s (190 GSM)",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Lengan Panjang Rib Elastis",
        description:
          "Kaos lengan panjang berbahan 100% Katun Combed 24s yang sejuk dengan sablon DTF.",
      };
    default:
      return {
        label: "Kaos Combed 24s",
        fabric: "Katun Combed 24s (190 GSM)",
        curing: "Sablon DTF (Direct to Film)",
        fit: "Regular Fit",
        description:
          "Kaos berbahan 100% Katun Combed 24s yang sejuk, jatuh rapi, dan dicetak dengan sablon DTF.",
      };
  }
}

interface ProductDetailModalProps {
  product: ProductModalData | null;
  initialMode?: "photo" | "3d";
  onClose: () => void;
  onAddToCart: (args: {
    product: ProductModalData;
    size: string;
    quantity: number;
    variantId: string;
    priceIdr: number;
  }) => boolean;
  onOpenInStudio?: (product: ProductModalData) => void;
}

export function ProductDetailModal({
  product,
  initialMode = "photo",
  onClose,
  onAddToCart,
  onOpenInStudio,
}: ProductDetailModalProps) {
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<"photo" | "3d">(initialMode);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState("L");
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!product) return;
    setMode(initialMode);
    setActivePhotoIndex(0);
    const inStock = product.sizes?.find((s) => (s.stockQty ?? 0) > 0)?.size;
    setSelectedSize(inStock || product.size || "L");
    setQuantity(1);
    setAdded(false);
    setNotice(null);
  }, [product, initialMode]);

  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [product, onClose]);

  if (!mounted || !product) return null;

  const rawSizeNames = (product.sizes || []).map((s) => s.size).filter(Boolean);
  const sizeList = rawSizeNames.length > 0 ? rawSizeNames : ["S", "M", "L", "XL", "XXL"];
  const activeOpt = product.sizes?.find((s) => s.size === selectedSize);
  const currentPrice = Number(activeOpt?.priceIdr ?? product.priceIdr) || 129000;
  const currentStock = activeOpt ? Number(activeOpt.stockQty ?? 0) : Number(product.stockQty ?? 25);
  const isOutOfStock = currentStock <= 0;
  const variantId = activeOpt?.variantId || product.id;
  const specs = getApparelSpecs(product.apparelSlug);
  const rawDesc = product.description?.trim();
  const isMismatchedCombed =
    Boolean(rawDesc) &&
    product.apparelSlug !== "tshirt" &&
    product.apparelSlug !== "longsleeve" &&
    /katun\s+combed/i.test(rawDesc!);
  const resolvedDescription = !rawDesc || isMismatchedCombed ? specs.description : rawDesc;

  const studioHref = `/studio?apparel=${encodeURIComponent(product.apparelSlug)}&color=${encodeURIComponent(product.colorHex)}${
    product.frontDecalUrl ? `&decalFront=${encodeURIComponent(product.frontDecalUrl)}` : ""
  }&title=${encodeURIComponent(product.name)}`;

  const handleSubmitCart = () => {
    if (isOutOfStock) {
      setNotice(`Ukuran ${selectedSize} sedang habis. Silakan pilih ukuran lain.`);
      return;
    }
    const ok = onAddToCart({
      product,
      size: selectedSize,
      quantity,
      variantId,
      priceIdr: currentPrice,
    });
    if (ok) {
      setAdded(true);
      setNotice(null);
      setTimeout(() => setAdded(false), 1800);
    } else {
      setNotice("Stok tidak mencukupi untuk jumlah yang dipilih.");
    }
  };

  const content = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail ${product.name}`}
      data-lenis-prevent="true"
      onWheel={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90dvh] flex flex-col bg-surface rounded-3xl shadow-2xl text-text-primary font-sans overflow-hidden my-auto"
        data-lenis-prevent="true"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Frameless Top Bar (Category pill + Close button; no duplicate title) */}
        <div className="px-5 pt-4 pb-1 flex items-center justify-between bg-surface shrink-0">
          <span className="text-[11px] font-medium text-text-muted">
            {specs.label} · {product.colorName}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-canvas/80 hover:bg-canvas flex items-center justify-center text-text-muted hover:text-text-primary transition-colors cursor-pointer shrink-0"
            aria-label="Tutup modal"
          >
            <X size={15} />
          </button>
        </div>

        {/* Body */}
        <div
          ref={scrollRef}
          data-lenis-prevent="true"
          onWheel={(e) => e.stopPropagation()}
          className="flex-1 overflow-y-auto overscroll-y-contain px-5 pb-5 pt-2 sm:px-6 sm:pb-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-start"
          style={{ scrollbarWidth: "thin" }}
        >
          {/* Kiri: Foto & 3D Orbit */}
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1 bg-canvas/80 p-1 rounded-full text-xs font-medium">
              <button
                type="button"
                onClick={() => setMode("photo")}
                className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mode === "photo"
                    ? "bg-brand-accent text-white shadow-xs"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                <Eye size={13} />
                <span>Foto</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("3d")}
                className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 transition-colors cursor-pointer ${
                  mode === "3d"
                    ? "bg-brand-accent text-white shadow-xs"
                    : "text-text-muted hover:text-text-primary"
                }`}
              >
                <Box size={13} />
                <span>3D Orbit</span>
              </button>
            </div>

            <div
              className="relative w-full h-[320px] sm:h-[360px] rounded-2xl overflow-hidden bg-canvas/70 flex items-center justify-center"
              data-lenis-prevent="true"
              onWheel={(e) => {
                e.stopPropagation();
                if (scrollRef.current) scrollRef.current.scrollTop += e.deltaY;
              }}
            >
              {mode === "photo" ? (
                <Image
                  src={product.images[activePhotoIndex] || product.images[0] || "/products/tshirt-black.jpg"}
                  alt={product.name}
                  width={500}
                  height={625}
                  className="w-full h-full object-cover"
                  unoptimized={true}
                />
              ) : (
                <div className="w-full h-full relative" data-lenis-prevent="true">
                  <Showcase3DOrbitViewer
                    apparelSlug={product.apparelSlug}
                    colorHex={product.colorHex}
                    frontDecalUrl={
                      product.frontDecalUrl ||
                      (product.images[0] && !product.images[0].startsWith("/products/")
                        ? product.images[0]
                        : null)
                    }
                    className="h-full min-h-[320px] sm:min-h-[360px] border-none rounded-none"
                  />
                </div>
              )}
            </div>

            {mode === "photo" && product.images.length > 1 && (
              <div className="flex items-center gap-2">
                {product.images.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setActivePhotoIndex(i)}
                    className={`w-10 h-10 rounded-lg overflow-hidden border-2 transition-colors cursor-pointer ${
                      activePhotoIndex === i ? "border-brand-accent" : "border-border-subtle opacity-70"
                    }`}
                  >
                    <Image src={img} alt={`Foto ${i + 1}`} width={40} height={40} className="w-full h-full object-cover" unoptimized />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Kanan: Detail, Ukuran & CTA */}
          <div className="space-y-4">
            <div>
              <h2 className="font-display font-bold text-xl tracking-tight text-text-primary leading-snug">
                {product.name}
              </h2>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-xl font-bold text-brand-accent tabular-nums">
                  Rp {currentPrice.toLocaleString("id-ID")}
                </span>
                <span className="text-xs text-text-muted">· {product.colorName}</span>
              </div>
            </div>

            <p className="text-xs text-text-muted leading-relaxed">
              {resolvedDescription}
            </p>

            <div className="py-3 border-y border-border-subtle/50 space-y-2 text-xs">
              <div className="flex items-start gap-2.5 text-text-muted">
                <Shirt size={14} className="text-brand-accent shrink-0 mt-0.5" />
                <span>Kain: <strong className="text-text-primary font-medium">{specs.fabric}</strong></span>
              </div>
              <div className="flex items-start gap-2.5 text-text-muted">
                <Check size={14} className="text-brand-accent shrink-0 mt-0.5" />
                <span>Sablon: <strong className="text-text-primary font-medium">{specs.curing}</strong></span>
              </div>
              <div className="flex items-start gap-2.5 text-text-muted">
                <Truck size={14} className="text-brand-accent shrink-0 mt-0.5" />
                <span>Pengiriman: <strong className="text-text-primary font-medium">Gratis antar Kota Makassar</strong></span>
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5 text-xs">
                <span className="font-semibold text-text-primary">Pilih Ukuran</span>
                <span className="text-text-muted tabular-nums">
                  {isOutOfStock ? `Stok ${selectedSize} habis` : `Stok ${selectedSize}: ${currentStock} pcs`}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {sizeList.map((sz) => {
                  const opt = product.sizes?.find((s) => s.size === sz);
                  const avail = opt ? (opt.stockQty ?? 0) > 0 : true;
                  const selected = selectedSize === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        if (!avail) return;
                        setSelectedSize(sz);
                        setQuantity(1);
                        setNotice(null);
                      }}
                      disabled={!avail}
                      className={`py-2 rounded-lg text-xs font-bold border transition-colors flex items-center justify-center cursor-pointer ${
                        selected
                          ? "bg-brand-accent text-white border-brand-accent shadow-xs"
                          : avail
                          ? "bg-canvas border-border-subtle text-text-primary hover:border-text-primary/40"
                          : "bg-canvas/30 text-text-muted/35 border-transparent line-through cursor-not-allowed"
                      }`}
                    >
                      {sz}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-text-primary">Jumlah</span>
              <div className="flex items-center border border-border-subtle rounded-lg bg-canvas overflow-hidden">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Kurangi jumlah"
                  className="w-9 h-9 flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-surface transition-colors cursor-pointer"
                >
                  <Minus size={14} />
                </button>
                <span className="w-9 text-center font-semibold text-xs tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(Math.max(1, currentStock), q + 1))}
                  aria-label="Tambah jumlah"
                  className="w-9 h-9 flex items-center justify-center text-text-muted hover:text-text-primary hover:bg-surface transition-colors cursor-pointer"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            {notice && (
              <p role="status" className="text-xs font-medium text-amber-600 dark:text-amber-300">
                {notice}
              </p>
            )}

            <div className="space-y-2 pt-2 border-t border-border-subtle">
              <button
                type="button"
                onClick={handleSubmitCart}
                disabled={isOutOfStock}
                className={`w-full min-h-[44px] py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer ${
                  added
                    ? "bg-emerald-500 text-white"
                    : isOutOfStock
                    ? "bg-border-subtle text-text-muted cursor-not-allowed"
                    : "bg-brand-accent text-white hover:brightness-110"
                }`}
              >
                {added ? (
                  <>
                    <Check size={14} />
                    <span>Berhasil Masuk Keranjang</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag size={14} />
                    <span>
                      Masukkan Keranjang · Rp {(currentPrice * quantity).toLocaleString("id-ID")}
                    </span>
                  </>
                )}
              </button>

              <div className={`grid gap-2 ${product.shopeeUrl ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
                <Link
                  href={studioHref}
                  onClick={() => onOpenInStudio?.(product)}
                  className="w-full py-2.5 px-3 rounded-xl bg-canvas border border-border-subtle hover:border-brand-accent text-text-primary hover:text-brand-accent font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Buka &amp; Edit di Studio 3D</span>
                  <ArrowRight size={13} />
                </Link>
                {product.shopeeUrl && (
                  <a
                    href={product.shopeeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-3 rounded-xl bg-[#EE4D2D] hover:brightness-110 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-[filter] shadow-xs"
                  >
                    <span>Beli di Shopee</span>
                    <ExternalLink size={13} />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
