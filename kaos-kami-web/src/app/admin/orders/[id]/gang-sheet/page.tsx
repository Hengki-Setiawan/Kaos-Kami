import { db } from "@/lib/db";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/ui/PrintButton";
import { DECAL_SIDE_LABELS } from "@/lib/constants";
import { requirePageRoles } from "@/lib/security/authGuard";
export const dynamic = "force-dynamic";

// Gang Sheet A3 35cm — susun semua decal order jadi 1 lembar film DTF siap print (Cethak workflow)
export default async function GangSheetPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageRoles(["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"]);
  const { id } = await params;
  const order = await db.query.Order.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: { items: true, productionTasks: true },
  });
  if (!order) notFound();
  return (
    <div className="min-h-screen bg-canvas text-text-primary p-6 font-mono text-xs max-w-6xl mx-auto space-y-4">
      <Link href={`/admin/orders/${id}`} className="text-text-muted hover:text-text-primary transition-colors inline-block">← Kembali Detail</Link>
      <div className="flex justify-between items-center pb-4 border-b border-border-subtle">
        <h1 className="font-sans text-2xl font-bold uppercase">GANG SHEET A3 — <span className="font-mono tabular-nums">{order.orderNumber}</span></h1>
        <span className="px-3 py-1 rounded-full bg-brand-accent text-white font-bold">35cm ROLL</span>
      </div>
      <div className="bg-white text-black p-4 rounded-2xl border border-border-subtle" style={{ width: "35cm", minHeight: "42cm", margin: "0 auto" }}>
        <div className="border-2 border-dashed border-black/20 p-4 grid grid-cols-2 gap-4">
          {order.productionTasks.map((t: any, idx: number) => (
            <div key={t.id} className="border border-black p-3 text-center">
              <div className="text-[10px] text-zinc-500">#{idx + 1} {(DECAL_SIDE_LABELS as Record<string, string>)[t.placementSide] || t.placementSide} — {t.printWidthCm != null && t.printHeightCm != null ? `${t.printWidthCm.toFixed(1)}×${t.printHeightCm.toFixed(1)}cm` : "dimensi belum terukur"} offset {t.offsetFromCollarCm != null ? `${t.offsetFromCollarCm.toFixed(1)}cm` : "—"}</div>
              <div className="mt-2 h-32 bg-zinc-100 border border-zinc-300 flex items-center justify-center text-zinc-400">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {t.printFileUrl ? <img src={t.printFileUrl} alt="master 300dpi" className="max-h-32" /> : t.mockupPreviewUrl ? <img src={t.mockupPreviewUrl} alt="preview" className="max-h-32" /> : "Master 300 DPI belum ada"}
              </div>
              <div className="text-[9px] mt-1">{t.notes || order.items.find((it: any) => it.id === t.orderItemId)?.snapshotName || "—"}</div>
            </div>
          ))}
          {order.productionTasks.length === 0 && <div className="col-span-2 text-center py-12 text-zinc-400">Belum ada task — tunggu settlement</div>}
        </div>
        <p className="text-[9px] text-zinc-500 mt-2 text-center">Cetak: Film PET 35cm → tabur powder → oven 160°C 120s → press 165°C 15s — via R2 `printFileUrl`</p>
      </div>
      <div className="flex gap-2 justify-center print:hidden">
        <PrintButton label="CETAK GANG SHEET PDF" />
        <a href={`/admin/orders/${order.id}/job-ticket`} className="px-4 py-2 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold transition-colors">JOB TICKET</a>
      </div>
    </div>
  );
}
