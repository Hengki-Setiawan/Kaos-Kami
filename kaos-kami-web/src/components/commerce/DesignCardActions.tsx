"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Edit2, Trash2, MoreHorizontal, Download, X } from "lucide-react";

/** Aksi kartu desain: ganti nama + unduh + hapus (milik sendiri). Tanpa prompt/confirm native. */
export function DesignCardActions({
  id,
  title,
  compactMenu = false,
  downloadUrl,
  downloadFilename,
}: {
  id: string;
  title: string;
  compactMenu?: boolean;
  downloadUrl?: string | null;
  downloadFilename?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [nextTitle, setNextTitle] = useState(title);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const callApi = async (method: string, body: object) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch("/api/designs", {
        method,
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) throw new Error(data?.error || "Gagal");
    } finally {
      clearTimeout(t);
    }
  };

  const doRename = async () => {
    const t = nextTitle.trim().slice(0, 60);
    if (!t || t === title) {
      setRenaming(false);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await callApi("PATCH", { id, title: t });
      setRenaming(false);
      router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal ganti nama");
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await callApi("DELETE", { id });
      setDeleting(false);
      router.refresh();
    } catch (e: any) {
      setMsg(e?.message || "Gagal hapus");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compactMenu ? "relative" : "flex gap-2"} ref={menuRef}>
      {compactMenu ? (
        <>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            disabled={busy}
            aria-label={`Menu opsi ${title}`}
            aria-expanded={menuOpen}
            className="w-9 h-9 rounded-xl bg-surface border border-border-subtle hover:border-border-strong text-text-muted hover:text-text-primary flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <MoreHorizontal size={16} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 bottom-11 z-40 w-44 rounded-xl bg-[#ffffff] dark:bg-[#18181b] border border-border-strong shadow-xl py-1.5 text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setNextTitle(title);
                  setRenaming(true);
                }}
                className="w-full px-3 py-2 text-left text-text-primary hover:bg-surface-elevated flex items-center gap-2 cursor-pointer"
              >
                <Edit2 size={13} className="text-text-muted" />
                <span>Ganti Nama</span>
              </button>

              {downloadUrl && (
                <a
                  href={downloadUrl}
                  download={downloadFilename || `${title.toLowerCase().replace(/\s+/g, "-")}-desain.png`}
                  target="_blank"
                  rel="noopener noreferrer"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="w-full px-3 py-2 text-left text-text-primary hover:bg-surface-elevated flex items-center gap-2 cursor-pointer"
                >
                  <Download size={13} className="text-text-muted" />
                  <span>Unduh Gambar</span>
                </a>
              )}

              <div className="my-1 border-t border-border-subtle" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setDeleting(true);
                }}
                className="w-full px-3 py-2 text-left text-rose-500 hover:bg-rose-500/10 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 size={13} />
                <span>Hapus Desain</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <button
            onClick={() => {
              setNextTitle(title);
              setRenaming(true);
            }}
            disabled={busy}
            className="flex-1 py-1.5 px-2 rounded-lg bg-surface border border-border-subtle hover:border-brand-accent text-text-primary text-[11px] font-bold disabled:opacity-50 transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center gap-1.5 cursor-pointer"
            title="Ubah judul desain"
          >
            <Edit2 size={12} className="text-brand-accent" />
            <span>GANTI NAMA</span>
          </button>
          <button
            onClick={() => setDeleting(true)}
            disabled={busy}
            className="flex-1 py-1.5 px-2 rounded-lg bg-red-500/10 border border-red-500/30 hover:bg-red-500/20 text-red-300 text-[11px] font-bold disabled:opacity-50 transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-center gap-1.5 cursor-pointer"
            title="Hapus desain tersimpan"
          >
            <Trash2 size={12} className="text-red-400" />
            <span>HAPUS</span>
          </button>
        </>
      )}
      {msg && <p className="w-full font-mono text-[11px] text-amber-400 mt-1">{msg}</p>}

      {renaming && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          onClick={() => setRenaming(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Ganti nama desain"
        >
          <div
            className="w-full max-w-sm max-h-[90vh] overflow-y-auto rounded-2xl bg-surface border border-border-subtle p-5 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-sans font-bold text-base uppercase text-text-primary">Ganti nama desain</h3>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                aria-label="Tutup modal ganti nama"
                className="p-1 rounded-lg text-text-muted hover:text-text-primary hover:bg-surface-elevated cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <input
              value={nextTitle}
              onChange={(e) => setNextTitle(e.target.value.slice(0, 60))}
              maxLength={60}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") doRename();
                if (e.key === "Escape") setRenaming(false);
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary focus:outline-none focus:border-brand-accent"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="flex-1 py-2.5 rounded-xl bg-surface border border-border-subtle text-text-primary font-bold text-xs uppercase cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={doRename}
                disabled={busy}
                className="flex-1 py-2.5 rounded-xl bg-brand-accent text-white font-bold text-xs uppercase disabled:opacity-50 cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <ConfirmDialog
        open={deleting}
        title="Hapus desain?"
        message={`"${title}" akan dihapus permanen dan tidak bisa dikembalikan.`}
        confirmLabel="YA, HAPUS"
        danger
        busy={busy}
        onConfirm={doDelete}
        onCancel={() => setDeleting(false)}
      />
    </div>
  );
}
