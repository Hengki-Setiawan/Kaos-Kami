import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { OrderRefund } from "@/lib/drizzle-schema";
import {
  Printer,
  Download,
  FileText,
  Clock,
  CheckCircle2,
  Package,
  MessageCircle,
  ArrowLeft,
  Ruler,
  Eye,
  Layers,
  AlertTriangle,
  MapPin,
  ExternalLink,
} from "lucide-react";
import OrderInspector3D from "@/components/admin/OrderInspector3DLazy";
import { OrderAdminActions } from "@/components/admin/OrderAdminActions";
import { OrderPrintThermalButton } from "@/components/admin/OrderPrintThermalButton";
import { AdminWhatsAppDispatch } from "@/components/admin/AdminWhatsAppDispatch";
import { computeFlatWorkshopPlacement } from "@/lib/workshopBlueprint";
import { requirePageRoles } from "@/lib/security/authGuard";

interface AdminOrderDetailPageProps {
  params: Promise<{ id: string }>;
}

export const revalidate = 0;

export default async function AdminOrderDetailPage({ params }: AdminOrderDetailPageProps) {
  await requirePageRoles(["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF", "COURIER"]);
  const { id } = await params;
  const order = await db.query.Order.findFirst({
    where: (t, { eq }) => eq(t.id, id),
    with: {
      items: { with: { design: { with: { category: true } } } },
      productionTasks: true,
      // Jangan kirim seluruh baris User (passwordHash dkk) ke client.
      user: {
        columns: {
          id: true,
          name: true,
          phoneNumber: true,
          role: true,
          phoneVerified: true,
        },
      },
      shippingAddress: true,
      payment: true,
      statusHistory: {
        orderBy: (t, { asc }) => asc(t.createdAt),
      },
    },
  });

  if (!order) {
    notFound();
  }

  // Late payment: order sudah CANCELLED/REJECTED/DESIGN_REVIEW tetapi
  // webhook mencatat uang masuk + OrderRefund PENDING. Admin harus bisa
  // menyelesaikan refund ini tanpa restore stok.
  const latePaymentRefund = await db.query.OrderRefund.findFirst({
    where: (t, { and, eq, like }) =>
      and(
        eq(t.orderId, order.id),
        eq(t.status, "PENDING"),
        like(t.reason, "LATE_PAYMENT%")
      ),
    columns: { id: true },
  });

  // Seed inspector: desain asli item pertama (decals + warna + ukuran).
  // Parse defensif: JSON rusak = inspector generik, bukan crash.
  let inspectorSeed: {
    decals: any[];
    colorHex: string;
    colorName: string;
    size: string;
    apparel: "tshirt" | "longsleeve" | "crewneck" | "hoodie" | "shirt";
  } | null = null;
  try {
    const first = order.items[0];
    const d: any = (first as any)?.design;
    if (d?.decals) {
      const decals = JSON.parse(d.decals);
      if (Array.isArray(decals)) {
        const slug = String((d as any)?.category?.slug || "").toLowerCase();
        inspectorSeed = {
          decals,
          colorHex: String((first as any)?.snapshotColorHex || d.colorHex || "#121214"),
          colorName: String((first as any)?.snapshotColorName || d.colorName || "Custom"),
          size: String((first as any)?.snapshotSize || "L"),
          apparel: (["tshirt", "longsleeve", "crewneck", "hoodie", "shirt"].includes(slug) ? slug : "tshirt") as any,
        };
      }
    }
  } catch {}

  // Mask WA konsisten dengan daftar (/admin/orders + /admin/customers, UU PDP).
  function maskPhone(p?: string | null) {
    if (!p) return "-";
    return `${p.slice(0, 4)}****${p.slice(-2)}`;
  }

  // wa.me guard + normalisasi prefix Indonesia 62: 08… → 628…, 8… → 628…,
  // 62… tetap. Nomor kosong/invalid = tanpa link WA.
  const rawWa = order.user?.phoneNumber || order.shippingAddress?.phoneNumber || "";
  const waDigits = rawWa.replace(/[^0-9]/g, "");
  const waNormalized = waDigits.startsWith("62")
    ? waDigits
    : waDigits.startsWith("0")
      ? `62${waDigits.slice(1)}`
      : waDigits.length >= 9
        ? `62${waDigits}`
        : waDigits;
  const waMessage = encodeURIComponent(
    `*Halo ${order.user?.name || "Pelanggan"}*, update dari Workshop Kaos Kami mengenai pesanan Anda *${order.orderNumber}*:`
  );
  const waLink = waNormalized.length >= 11 ? `https://wa.me/${waNormalized}?text=${waMessage}` : null;

  // Rekap kebutuhan bahan polos (Blank Garment Pull Matrix) untuk tim workshop
  const blankSummary = order.items.reduce<Record<string, number>>((acc, it) => {
    const key = `${it.snapshotColorName || "Warna"} - Size ${it.snapshotSize || "Std"}`;
    acc[key] = (acc[key] || 0) + it.quantity;
    return acc;
  }, {});
  const totalBlanks = order.items.reduce((s, it) => s + it.quantity, 0);

  return (
    <div className="p-5 sm:p-8 space-y-6 max-w-6xl mx-auto font-mono text-xs">
      {/* Back Link */}
      <Link
        href="/admin/orders"
        className="inline-flex items-center gap-2 text-text-muted hover:text-brand-accent transition-colors"
      >
        <ArrowLeft size={14} />
        <span>KEMBALI KE DAFTAR PESANAN</span>
      </Link>

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="font-sans text-2xl sm:text-3xl font-bold uppercase tracking-tight text-text-primary">
              ORDER <span className="font-mono">#{order.orderNumber}</span>
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-brand-accent/15 text-brand-accent border border-brand-accent/30">
              {order.status}
            </span>
          </div>
          <p className="text-text-muted mt-0.5">
            Dibuat pada {new Date(order.createdAt).toLocaleString("id-ID")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {waLink ? (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3.5 rounded-xl bg-[#25D366]/15 border border-[#25D366]/40 text-emerald-700 dark:text-[#25D366] hover:bg-[#25D366] hover:text-white font-bold transition-colors flex items-center gap-1.5"
            >
              <MessageCircle size={14} />
              <span>CHAT WA CUSTOMER</span>
            </a>
          ) : (
            <span className="py-2.5 px-3.5 rounded-xl bg-surface-elevated border border-border-subtle text-text-muted font-bold">
              NO. WA TIDAK TERSEDIA
            </span>
          )}

          <a
            href={`/admin/orders/${order.id}/job-ticket`}
            target="_blank"
            className="py-2 px-3 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold transition-colors flex items-center gap-1.5 text-xs"
          >
            <Printer size={14} className="text-brand-accent" />
            <span>Job Ticket (PDF)</span>
          </a>
          <a
            href={`/admin/orders/${order.id}/gang-sheet`}
            target="_blank"
            className="py-2 px-3 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold transition-colors flex items-center gap-1.5 text-xs"
          >
            <Layers size={14} className="text-brand-accent" />
            <span>Gang Sheet A3</span>
          </a>
          <OrderPrintThermalButton order={order as any} />
          <Link
            href="/admin/gang-sheet"
            className="py-2 px-3 rounded-xl bg-amber-400 text-neutral-950 font-black transition-[filter] flex items-center gap-1.5 hover:brightness-105 shadow-sm text-xs"
          >
            <Layers size={14} />
            <span>Gang Sheet 100×58</span>
          </Link>
        </div>
        <OrderAdminActions
          orderId={order.id}
          currentTracking={order.trackingNumber}
          orderStatus={order.status}
          deliveryMethod={order.deliveryMethod}
          latePaymentRefundPending={Boolean(latePaymentRefund)}
        />
      </div>

      {/* 360° 3D Inspector (BLUEPRINT-03 §5) — Orbit untuk verifikasi visual operator */}
      <div className="rounded-2xl bg-surface border border-border-subtle p-4 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
          <Eye size={14} className="text-brand-accent" />
          <span>INSPEKSI VISUAL 360° — VERIFIKASI MODEL 3D PESANAN</span>
        </h2>
        <div className="h-[420px] rounded-xl overflow-hidden border border-border-subtle bg-[#0E0E10] relative">
          <OrderInspector3D seed={inspectorSeed} />
          <div className="absolute bottom-2 left-2 px-2 py-1 rounded bg-black/75 text-[10px] font-mono text-white border border-white/15">
            Drag untuk rotasi 360° • Scroll untuk zoom • Cocokkan dengan Job Ticket dimensi
          </div>
        </div>
        <p className="text-[11px] font-mono text-text-muted">
          {inspectorSeed
            ? "Menampilkan desain asli pesanan (warna, ukuran & sablon item pertama). Cocokkan dengan Job Ticket sebelum film DTF dicetak."
            : "Desain kustom tidak tersimpan — tampil model generik. Cocokkan manual dengan Job Ticket."}
        </p>
      </div>

      {/* Main Grid: Workshop Specs & Customer Info */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Production Specs & High-Res Vault */}
        <div className="lg:col-span-2 space-y-6">
          {/* Job Ticket / Physical Dimension Card */}
          <div className="p-5 rounded-2xl bg-surface border border-border-subtle space-y-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
              <Ruler size={14} className="text-brand-accent" />
              <span>SPESIFIKASI TEKNIS CETAK SABLON (JOB TICKET)</span>
            </h2>

            {/* Rekap Blank Garment Warehouse Pull Matrix */}
            <div className="p-3 rounded-xl bg-canvas border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Package size={14} className="text-amber-500 shrink-0" />
                <span className="font-bold text-text-primary uppercase text-[11px]">
                  Bahan Kaos Polos Gudang ({totalBlanks} pcs):
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(blankSummary).map(([spec, count]) => (
                  <span
                    key={spec}
                    className="px-2 py-0.5 rounded-md bg-surface-elevated border border-border-subtle text-text-primary font-bold text-[10px]"
                  >
                    {spec}: <strong className="text-amber-600 dark:text-amber-400">{count} pcs</strong>
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {order.items.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl bg-canvas/70 border border-border-subtle space-y-3"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="font-bold text-text-primary text-sm block">
                        #{idx + 1}. {item.snapshotName}
                      </span>
                      <span className="text-[11px] text-text-muted">
                        Ukuran: <strong className="text-text-primary">{item.snapshotSize}</strong> · Warna:{" "}
                        <strong className="text-text-primary">{item.snapshotColorName}</strong> · Qty:{" "}
                        <strong className="text-brand-accent">{item.quantity} pcs</strong>
                      </span>
                    </div>

                    <span className="font-bold text-text-primary">
                      Rp {item.lineTotalIdr.toLocaleString("id-ID")}
                    </span>
                  </div>

                  {/* Physical DTF Calibration Limits — render ALL ProductionTask decals for this item */}
                  {(() => {
                    const itemTasks = order.productionTasks.filter((t: any) => t.orderItemId === item.id);
                    const tasksToShow = itemTasks.length > 0 ? itemTasks : [null];
                    return tasksToShow.map((task: any, tIdx: number) => {
                      const flat = task
                        ? computeFlatWorkshopPlacement({
                            apparelType: item.snapshotName,
                            size: item.snapshotSize,
                            targetSide: task.placementSide,
                            printWidthCm: task.printWidthCm,
                            printHeightCm: task.printHeightCm,
                            offsetFromCollarCm: task.offsetFromCollarCm,
                          })
                        : null;
                      return (
                        <div key={task?.id ?? `empty-${tIdx}`} className="space-y-2 p-3 rounded-lg bg-black/50 border border-white/5 text-[11px]">
                          {task && (
                            <div className="text-[10px] font-bold uppercase tracking-wider text-brand-accent/90">
                              Sablon #{tIdx + 1} · Sisi: {task.placementSide || "front"}
                            </div>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <span className="block text-text-muted">LEBAR CETAK (MAX 35CM):</span>
                              {task?.printWidthCm ? (
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="font-bold text-emerald-400 flex items-center gap-1">
                                    <Ruler size={11} className="text-brand-accent shrink-0" />
                                    <span>{task.printWidthCm.toFixed(1)} cm</span>
                                  </span>
                                  {task.printWidthCm <= 35.0 ? (
                                    <span className="px-1.5 py-0.2 text-[9px] rounded bg-emerald-500/20 text-emerald-300 font-bold">
                                      Aman DTF
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.2 text-[9px] rounded bg-rose-500/20 text-rose-300 font-bold flex items-center gap-1">
                                      <AlertTriangle size={9} />
                                      <span>Over 35cm</span>
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="font-bold text-amber-400 flex items-center gap-1 mt-0.5">
                                  <AlertTriangle size={11} />
                                  <span>Belum terukur — hitung di Studio</span>
                                </span>
                              )}
                            </div>
                            <div>
                              <span className="block text-text-muted">TINGGI CETAK:</span>
                              {task?.printHeightCm ? (
                                <span className="font-bold text-emerald-400 mt-0.5 flex items-center gap-1">
                                  <Ruler size={11} className="text-brand-accent shrink-0" />
                                  <span>{task.printHeightCm.toFixed(1)} cm</span>
                                </span>
                              ) : (
                                <span className="font-bold text-amber-400 mt-0.5 block">Belum terukur</span>
                              )}
                            </div>
                            <div>
                              <span className="block text-text-muted">JARAK DARI KERAH:</span>
                              {task?.offsetFromCollarCm ? (
                                <span className="font-bold text-brand-accent mt-0.5 block">↓ ~{task.offsetFromCollarCm.toFixed(1)} cm di bawah rib</span>
                              ) : (
                                <span className="font-bold text-amber-400 mt-0.5 block">Belum terukur</span>
                              )}
                            </div>
                          </div>

                          {flat && (
                            <div className="pt-2 border-t border-white/5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px]">
                              <div>
                                <span className="text-text-muted block">JAHITAN SAMPING KIRI:</span>
                                <span className="font-bold text-cyan-400">← {flat.leftSeamMarginCm.toFixed(1)} cm</span>
                              </div>
                              <div>
                                <span className="text-text-muted block">JAHITAN SAMPING KANAN:</span>
                                <span className="font-bold text-cyan-400">{flat.rightSeamMarginCm.toFixed(1)} cm →</span>
                              </div>
                              <div>
                                <span className="text-text-muted block">SISA KELIM BAWAH:</span>
                                <span className="font-bold text-emerald-400">↑ {flat.bottomHemMarginCm.toFixed(1)} cm</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    });
                  })()}

                  {/* High-Res Asset Download for AcroRIP — ALL tasks for this item */}
                  <div className="pt-2 flex flex-wrap gap-2">
                    {(() => {
                      const itemTasks = order.productionTasks.filter((t: any) => t.orderItemId === item.id);
                      if (itemTasks.length === 0) {
                        return (
                          <span className="py-2 px-3 rounded-lg bg-surface border border-white/10 text-text-muted text-[11px] flex items-center gap-1.5">
                            <Download size={13} />
                            <span>Master 300 DPI: Menunggu upload operator (R2)</span>
                          </span>
                        );
                      }
                      return itemTasks.map((task: any, tIdx: number) => {
                        const rawUrl = task?.rawAssetUrl || task?.mockupPreviewUrl || task?.printFileUrl;
                        return rawUrl ? (
                          <a
                            key={task.id || tIdx}
                            href={rawUrl}
                            target="_blank"
                            download={`master-${order.orderNumber}-${idx + 1}-${task.placementSide || tIdx + 1}.png`}
                            className="py-2 px-3 rounded-lg bg-brand-accent/20 border border-brand-accent/40 text-brand-accent hover:bg-brand-accent hover:text-canvas transition-[color,background-color,border-color,opacity,transform,box-shadow] font-bold text-[11px] flex items-center gap-1.5"
                          >
                            <Download size={13} />
                            <span>
                              DOWNLOAD MASTER {itemTasks.length > 1 ? `#${tIdx + 1} (${task.placementSide})` : "RAW"} (300 DPI)
                            </span>
                          </a>
                        ) : (
                          <span key={task.id || tIdx} className="py-2 px-3 rounded-lg bg-surface border border-white/10 text-text-muted text-[11px] flex items-center gap-1.5">
                            <Download size={13} />
                            <span>Master #{tIdx + 1} ({task.placementSide}): Menunggu upload (R2)</span>
                          </span>
                        );
                      });
                    })()}
                    <a
                      href={`/admin/orders/${order.id}/job-ticket`}
                      target="_blank"
                      className="py-2 px-3 rounded-lg bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-bold text-[11px] flex items-center gap-1.5 transition-colors"
                    >
                      <FileText size={13} className="text-brand-accent" />
                      <span>JOB TICKET PDF</span>
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Audit Trail Timeline */}
          <div className="p-5 rounded-2xl bg-surface border border-border-subtle space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
              <Clock size={14} className="text-brand-accent" />
              <span>RIWAYAT STATUS & AUDIT LOG PRODUKSI</span>
            </h2>

            <div className="divide-y divide-border-subtle border border-border-subtle rounded-xl bg-canvas/50">
              {order.statusHistory.map((hist) => (
                <div key={hist.id} className="p-3 flex justify-between items-center text-[11px]">
                  <div>
                    <span className="font-bold text-text-primary block">{hist.status}</span>
                    <span className="text-text-muted">{hist.note || "Perubahan status sistem"}</span>
                  </div>
                  <span className="text-text-muted whitespace-nowrap">
                    {new Date(hist.createdAt).toLocaleString("id-ID", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
          {/* Komplain customer (event bertanda [KOMPLAIN:KATEGORI] — POST /api/complaints) */}
          <div className="p-5 rounded-2xl bg-surface border border-border-subtle space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
              <MessageCircle size={14} className="text-amber-500" />
              <span>KOMPLAIN CUSTOMER</span>
            </h2>

            {(() => {
              const complaints = order.statusHistory.filter((h: any) =>
                typeof h.note === "string" && h.note.startsWith("[KOMPLAIN")
              );
              if (complaints.length === 0) {
                return (
                  <p className="text-[11px] font-mono text-text-muted">
                    Belum ada komplain untuk order ini.
                  </p>
                );
              }
              return (
                <div className="divide-y divide-border-subtle border border-amber-500/25 rounded-xl bg-amber-500/[0.06]">
                  {complaints.map((c: any) => {
                    const m = String(c.note || "").match(/^\[KOMPLAIN:?([^\]]*)\]\s*([\s\S]*)$/);
                    const category = (m?.[1] || "LAINNYA").trim() || "LAINNYA";
                    const rest = (m?.[2] || String(c.note || "")).trim();
                    const photoIdx = rest.indexOf("| Foto: ");
                    const message = photoIdx >= 0 ? rest.slice(0, photoIdx).trim() : rest;
                    const photo = photoIdx >= 0 ? rest.slice(photoIdx + "| Foto: ".length).trim() : null;
                    return (
                      <div key={c.id} className="p-3 space-y-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40">
                            {category}
                          </span>
                          <span className="text-text-muted">
                            status saat lapor: <strong className="text-text-primary">{c.status}</strong>
                          </span>
                          <span className="text-text-muted ml-auto whitespace-nowrap">
                            {new Date(c.createdAt).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="text-text-primary leading-relaxed">{message || "(tanpa pesan)"}</p>
                        {photo && (
                          <a
                            href={photo}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-brand-accent hover:underline font-bold"
                          >
                            <Eye size={12} />
                            <span>LIHAT FOTO BUKTI</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Catatan review desain (marker [REVIEW...]/[DITOLAK...] dari /api/admin/orders/[id]/review) */}
          <div className="p-5 rounded-2xl bg-surface border border-border-subtle space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
              <FileText size={14} className="text-brand-accent" />
              <span>CATATAN REVIEW DESAIN</span>
            </h2>

            {(() => {
              const RE_REVIEW_NOTE = /(\[REVIEW|REVIEW:|DITOLAK|DISETUJUI|ditolak|disetujui|REJECT|templateId|resolusi-kurang|luar-area-cetak|warna-tak-cetak|font-tipis)/i;
              const notes = order.statusHistory.filter(
                (h: any) =>
                  !String(h.note || "").startsWith("[KOMPLAIN") && RE_REVIEW_NOTE.test(String(h.note || ""))
              );
              if (notes.length === 0) {
                return (
                  <p className="text-[11px] font-mono text-text-muted">
                    Belum ada catatan review — putuskan via{" "}
                    <Link href="/admin/orders" className="text-brand-accent hover:underline font-bold">
                      DAFTAR PESANAN
                    </Link>
                    .
                  </p>
                );
              }
              return (
                <div className="divide-y divide-border-subtle border border-border-subtle rounded-xl bg-canvas/50">
                  {notes.map((h: any) => (
                    <div key={h.id} className="p-3 flex justify-between items-start gap-3 text-[11px]">
                      <div className="min-w-0">
                        <span className="font-bold text-text-primary block">{h.status}</span>
                        <span className="text-text-muted break-words">{h.note || "Catatan review"}</span>
                      </div>
                      <span className="text-text-muted whitespace-nowrap shrink-0">
                        {new Date(h.createdAt).toLocaleString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </div>
        <div className="space-y-6">
          {/* Quick WhatsApp Dispatch Module */}
          <AdminWhatsAppDispatch
            recipientName={order.shippingAddress?.recipientName || order.user?.name || "Pelanggan"}
            phoneNumber={order.user?.phoneNumber || order.shippingAddress?.phoneNumber}
            orderNumber={order.orderNumber}
            orderStatus={order.status}
            deliveryMethod={order.deliveryMethod}
            trackingNumber={order.trackingNumber}
          />

          {/* Customer & Shipping Card */}
          <div className="p-5 rounded-2xl bg-[#141416] border border-white/5 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
              <Package size={14} className="text-brand-accent" />
              <span>INFO PELANGGAN & PENGIRIMAN</span>
            </h2>

            <div className="space-y-2">
              <div>
                <span className="block text-text-muted text-[10px]">NAMA PEMESAN:</span>
                <span className="font-bold text-text-primary text-sm">
                  {order.shippingAddress?.recipientName || order.user?.name || "Pelanggan"}
                </span>
              </div>
              <div>
                <span className="block text-text-muted text-[10px]">WHATSAPP:</span>
                <span className="font-bold text-brand-accent">
                  {maskPhone(order.user?.phoneNumber || order.shippingAddress?.phoneNumber)}
                </span>
              </div>
              <div>
                <span className="block text-text-muted text-[10px]">METODE PENGIRIMAN:</span>
                <span className="font-bold text-text-primary">{order.deliveryMethod}</span>
              </div>
              <div>
                <span className="block text-text-muted text-[10px]">ALAMAT LENGKAP:</span>
                <p className="text-text-muted leading-relaxed">
                  {order.shippingAddress?.fullAddress || "Ambil di Workshop Kaos Kami (Self Pick-up)"}
                </p>
              </div>
              {order.courierNotes && (
                <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px]">
                  <strong>Catatan:</strong> {order.courierNotes.replace(/\[TIER:[^\]]*\]\s*/g, "").trim() || "—"}
                </div>
              )}

              {(() => {
                const combined = `${order.courierNotes || ""} ${order.shippingAddress?.fullAddress || ""} ${order.notes || ""}`;
                const gpsMatch = combined.match(/\[?GPS:\s*(-?\d+\.\d+),\s*(-?\d+\.\d+)\]?/i) || combined.match(/(-?\d+\.\d{4,}),\s*(-?\d+\.\d{4,})/);
                if (!gpsMatch) return null;
                const lat = gpsMatch[1];
                const lon = gpsMatch[2];
                return (
                  <div className="pt-1.5">
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2 px-3 rounded-xl bg-brand-accent/15 hover:bg-brand-accent border border-brand-accent/40 text-brand-accent hover:text-white transition-colors font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-xs cursor-pointer group"
                    >
                      <MapPin size={13} className="shrink-0 group-hover:scale-110 transition-transform" />
                      <span>RUTE GOOGLE MAPS KURIR ({lat}, {lon})</span>
                      <ExternalLink size={11} className="opacity-70" />
                    </a>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Payment Card */}
          <div className="p-5 rounded-2xl bg-surface border border-border-subtle space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-2">
              <CheckCircle2 size={14} className="text-brand-accent" />
              <span>RINGKASAN PEMBAYARAN</span>
            </h2>

            <div className="space-y-1.5 pt-1">
              <div className="flex justify-between text-text-muted">
                <span>Subtotal Kaos</span>
                <span>Rp {order.subtotalIdr.toLocaleString("id-ID")}</span>
              </div>
              <div className="flex justify-between text-text-muted">
                <span>Ongkos Kirim</span>
                <span>Rp {order.shippingCostIdr.toLocaleString("id-ID")}</span>
              </div>
              {order.discountIdr > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Diskon kupon</span>
                  <span>−Rp {order.discountIdr.toLocaleString("id-ID")}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline pt-2 border-t border-border-subtle text-sm font-bold text-text-primary">
                <span>TOTAL:</span>
                <span className="text-brand-accent text-base">
                  Rp {order.totalIdr.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="pt-2 space-y-1 border-t border-border-subtle">
                <div className="flex justify-between text-text-muted">
                  <span>Metode</span>
                  <span className="text-text-primary font-bold">{order.payment?.method || "—"}</span>
                </div>
                <div className="flex justify-between text-text-muted">
                  <span>Status bayar</span>
                  <span className="text-text-primary font-bold">{order.payment?.status || "—"}</span>
                </div>
                <div className="flex justify-between text-text-muted">
                  <span>Referensi</span>
                  <span className="text-text-primary font-bold break-all text-right max-w-[60%]">{order.payment?.providerRef || "—"}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
