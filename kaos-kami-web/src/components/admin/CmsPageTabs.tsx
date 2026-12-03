"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CmsHeroForm } from "@/components/admin/CmsHeroForm";
import { CmsAnnouncementForm } from "@/components/admin/CmsAnnouncementForm";
import {
  Sparkles,
  Megaphone,
  ShoppingBag,
  Package,
  ChevronRight,
} from "lucide-react";

export function CmsPageTabs() {
  const [activeTab, setActiveTab] = useState<"home" | "announcement">("home");

  return (
    <div className="space-y-6">
      {/* CMS TAB STRIP */}
      <div className="flex items-center gap-2 border-b border-border-subtle pb-1">
        <button
          type="button"
          onClick={() => setActiveTab("home")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === "home"
              ? "bg-surface text-brand-accent border border-border-subtle shadow-xs"
              : "text-text-muted hover:text-text-primary"
          }`}
        >
          <Sparkles size={14} />
          <span>Konten Halaman Beranda (4 Seksi)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("announcement")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
            activeTab === "announcement"
              ? "bg-surface text-brand-accent border border-border-subtle shadow-xs"
              : "text-text-muted hover:text-text-primary"
          }`}
        >
          <Megaphone size={14} />
          <span>Pengumuman Promo Ticker</span>
        </button>
      </div>

      {/* ACTIVE TAB CONTENT */}
      {activeTab === "home" && <CmsHeroForm />}
      {activeTab === "announcement" && <CmsAnnouncementForm />}
    </div>
  );
}
