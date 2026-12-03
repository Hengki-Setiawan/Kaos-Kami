"use client";

import React, { useState } from "react";
import { useCartStore } from "@/store/useCartStore";

interface ReorderItem {
  productVariantId?: string | null;
  designId?: string | null;
  quantity: number;
  unitPriceIdr?: number;
  name?: string;
  size?: string;
  colorName?: string;
  image?: string | null;
}

/** Pesan lagi: 1 request batch → harga 100% server (audit #24). */
export function ReorderButton({ userId, items }: { userId: string; items: ReorderItem[] }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [detail, setDetail] = useState("");
  // Keranjang = drawer (tak ada rute /cart). Label "BUKA KERANJANG" WAJIB
  // membuka drawer via openCart(), bukan Link ke /catalog.
  const openCart = useCartStore((s) => s.openCart);

  const reorder = async () => {
    if (state === "busy") return;
    setState("busy");
    setDetail("");
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 20000);
      const res = await fetch("/api/cart/items/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          userId,
          items: items.map((it) => ({
            productVariantId: it.productVariantId || undefined,
            designId: it.designId || undefined,
            quantity: it.quantity,
          })),
        }),
      });
      clearTimeout(t);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || "Gagal");
      // U4: pesan server (termasuk nama varian habis) diutamakan bila ada.
      setDetail(
        (data as any)?.message ||
          (data.skipped > 0 ? `${data.added} masuk, ${data.skipped} tak tersedia` : `${data.added} item masuk keranjang`)
      );

      // Hydrate ke useCartStore agar cart drawer langsung berisi item yang dipesan lagi
      if (data.added > 0) {
        const cartStore = useCartStore.getState();
        for (const it of items) {
          if (it.productVariantId || it.designId) {
            cartStore.addItem({
              id: it.productVariantId || it.designId || `item-${Date.now()}`,
              name: it.name || "Produk Kaos Kami",
              priceIdr: it.unitPriceIdr || 0,
              size: it.size || "All Size",
              colorName: it.colorName || "Standar",
              colorHex: "#121214",
              image: it.image || "/images/placeholder-tee.png",
              quantity: it.quantity || 1,
              productVariantId: it.productVariantId || undefined,
              designId: it.designId || undefined,
              isCustom: !it.productVariantId && !!it.designId,
            });
          }
        }
      }

      setState("done");
    } catch (e: any) {
      setDetail(e?.message || "Gagal");
      setState("error");
      setTimeout(() => setState("idle"), 4000);
    }
  };

  if (state === "done") {
    return (
      <span className="inline-flex items-center gap-2 text-[11px]">
        <span className="text-emerald-600 dark:text-emerald-400 font-bold">✔ {detail}</span>
        <button
          type="button"
          onClick={openCart}
          className="px-3 py-1.5 rounded-xl bg-brand-accent text-white font-bold hover:brightness-110 cursor-pointer"
        >
          BUKA KERANJANG
        </button>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        onClick={reorder}
        disabled={state === "busy"}
        className="px-3.5 py-1.5 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold hover:text-brand-accent transition-[color,background-color,border-color,opacity,transform,box-shadow] text-[11px] disabled:opacity-60 cursor-pointer"
      >
        {state === "busy" ? "MENAMBAH…" : "PESAN LAGI"}
      </button>
      {state === "error" && <span className="text-rose-600 dark:text-rose-400 text-[11px]">{detail || "Gagal, coba lagi"}</span>}
    </span>
  );
}
