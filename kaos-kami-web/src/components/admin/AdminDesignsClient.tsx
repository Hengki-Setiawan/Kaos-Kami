"use client";

import React, { useMemo, useState } from "react";
import { Download, Palette, Search, Users } from "lucide-react";

interface CategoryStat {
  categoryId: string;
  count: number;
}

interface UserDesignStat {
  userId: string;
  name: string;
  phone: string;
  count: number;
}

interface DesignRow {
  id: string;
  title: string;
  categoryId: string;
  colorName: string;
  size: string;
  priceIdr: number;
  status: string;
  userName: string;
  createdAt: string;
}

export function AdminDesignsClient({
  totalDesigns,
  uniqueCreators,
  guestDesigns,
  byCategory,
  topUsers,
  designs,
}: {
  totalDesigns: number;
  uniqueCreators: number;
  guestDesigns: number;
  byCategory: CategoryStat[];
  topUsers: UserDesignStat[];
  designs: DesignRow[];
}) {
  const [query, setQuery] = useState("");
  const topCategory = byCategory[0]?.categoryId || "-";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return designs;
    return designs.filter((d) =>
      `${d.title} ${d.categoryId} ${d.colorName} ${d.userName}`.toLowerCase().includes(q)
    );
  }, [designs, query]);

  const exportCsv = () => {
    const header = ["ID", "Judul", "Kategori", "Warna", "Ukuran", "Harga (IDR)", "Status", "Pembuat", "Tanggal"];
    const rows = filtered.map((d) => [
      d.id,
      `"${d.title.replace(/"/g, '""')}"`,
      d.categoryId,
      d.colorName,
      d.size,
      String(d.priceIdr),
      d.status,
      `"${d.userName.replace(/"/g, '""')}"`,
      d.createdAt,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `desain-user-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto font-sans text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-subtle">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-primary flex items-center gap-2">
            <Palette size={20} className="text-brand-accent" />
            <span>Desain User (Studio 3D)</span>
          </h1>
          <p className="text-text-muted text-xs mt-0.5">
            Rekap desain tersimpan per pengguna &amp; kategori (agregasi hemat kuota Turso).
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="px-3.5 py-2 rounded-xl bg-emerald-500/12 border border-emerald-500/30 hover:bg-emerald-500 hover:text-white text-emerald-700 dark:text-emerald-400 font-semibold transition-colors flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <Download size={14} />
          <span>Ekspor CSV</span>
        </button>
      </div>

      {/* 3 KPI Ringkas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1">
          <span className="text-text-muted font-medium">Total Desain Tersimpan</span>
          <p className="text-2xl font-bold text-text-primary tabular-nums">{totalDesigns}</p>
          <p className="text-[11px] text-text-muted">{guestDesigns} desain mode tamu</p>
        </div>
        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1">
          <span className="text-text-muted font-medium">Pengguna Aktif Mendesain</span>
          <p className="text-2xl font-bold text-text-primary tabular-nums">{uniqueCreators}</p>
          <p className="text-[11px] text-text-muted">Akun yang menyimpan karya</p>
        </div>
        <div className="p-4 rounded-2xl bg-surface border border-border-subtle space-y-1">
          <span className="text-text-muted font-medium">Model Terpopuler</span>
          <p className="text-2xl font-bold text-text-primary capitalize">{topCategory}</p>
          <p className="text-[11px] text-text-muted">{byCategory[0]?.count || 0} desain dibuat</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Jumlah Desain per User */}
        <div className="rounded-2xl bg-surface border border-border-subtle overflow-hidden">
          <div className="px-4 py-3 border-b border-border-subtle flex items-center gap-2">
            <Users size={15} className="text-brand-accent" />
            <h2 className="font-semibold text-sm text-text-primary">Top Pembuat Desain</h2>
          </div>
          <div className="divide-y divide-border-subtle">
            {topUsers.length === 0 ? (
              <p className="p-6 text-center text-text-muted">Belum ada data desain.</p>
            ) : (
              topUsers.map((u) => (
                <div key={u.userId} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-text-primary truncate">{u.name}</p>
                    <p className="text-[11px] text-text-muted">{u.phone}</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-brand-accent/10 text-brand-accent font-bold tabular-nums shrink-0">
                    {u.count} desain
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Daftar Desain Terbaru */}
        <div className="lg:col-span-2 rounded-2xl bg-surface border border-border-subtle overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="font-semibold text-sm text-text-primary">Desain Terbaru (Maks 60)</h2>
            <div className="relative w-full sm:w-64">
              <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari judul, kategori, pembuat..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-canvas border border-border-subtle text-text-primary text-xs focus:outline-none focus:border-brand-accent"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-[11px] text-text-muted bg-black/[0.02] dark:bg-white/[0.02]">
                  <th className="py-2.5 px-3.5">Desain</th>
                  <th className="py-2.5 px-3.5">Pembuat</th>
                  <th className="py-2.5 px-3.5">Varian</th>
                  <th className="py-2.5 px-3.5 text-right">Estimasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-text-muted">
                      Tidak ada desain cocok.
                    </td>
                  </tr>
                ) : (
                  filtered.map((d) => (
                    <tr key={d.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 px-3.5">
                        <p className="font-semibold text-text-primary truncate max-w-[200px]">{d.title}</p>
                        <p className="text-[11px] text-text-muted capitalize">{d.categoryId}</p>
                      </td>
                      <td className="py-2.5 px-3.5 text-text-primary">{d.userName}</td>
                      <td className="py-2.5 px-3.5 text-text-muted">
                        {d.colorName} · {d.size}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-semibold text-text-primary tabular-nums">
                        Rp {d.priceIdr.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
