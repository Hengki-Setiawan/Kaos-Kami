import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { ShopConfig } from "@/lib/drizzle-schema";
import { EditShopConfigModal } from "@/components/admin/EditShopConfigModal";
import { WebsiteFeatureControls } from "@/components/admin/WebsiteFeatureControls";
import { SystemHealthMonitor } from "@/components/admin/SystemHealthMonitor";
import { ActivityLogTrigger } from "@/components/admin/ActivityLogTrigger";
import { QrisMandiriSettingsCard } from "@/components/admin/QrisMandiriSettingsCard";
import { isDevOrTest } from "@/lib/envMode";
import {
  SHOP_CONTACT_WHATSAPP,
  SHOP_LAT,
  SHOP_LON,
  SHOP_POSTAL_CODE,
  SHOP_WORKSHOP_ADDRESS,
} from "@/lib/shop";
import {
  Settings,
  MapPin,
  LayoutDashboard,
  ShoppingBag,
} from "lucide-react";

export const dynamic = "force-dynamic";

function withDefault(value: string | undefined, fallback: string) {
  if (value && value.trim()) return { text: value, isDefault: false };
  return { text: `${fallback} (default)`, isDefault: true };
}

export default async function AdminSettingsPage() {
  let myRole: string | null = null;
  try {
    const session = await auth.api.getSession({ headers: (await headers()) as any });
    myRole = ((session?.user as any)?.role as string) || null;
  } catch {
    myRole = null;
  }

  if (isDevOrTest() && myRole && myRole !== "CUSTOMER") {
    myRole = "SUPER_ADMIN";
  }

  if (myRole === "PRODUCTION_STAFF") {
    redirect("/admin/production");
  }
  if (myRole === "COURIER") {
    redirect("/admin/deliveries");
  }
  if (!myRole || !["ADMIN", "SUPER_ADMIN"].includes(myRole)) {
    redirect("/?denied=admin");
  }

  const dbConfigs = await db
    .select()
    .from(ShopConfig)
    .catch(() => []);
  const configMap = new Map(dbConfigs.map((c) => [c.key, c.value]));

  const customAddress = configMap.get("shop_address");
  const customWa = configMap.get("shop_whatsapp");
  const customPostal = configMap.get("shop_postal_code");

  const shopAddress = customAddress
    ? { text: customAddress, isDefault: false }
    : withDefault(process.env.SHOP_WORKSHOP_ADDRESS, SHOP_WORKSHOP_ADDRESS);
  const shopWa = customWa
    ? { text: customWa, isDefault: false }
    : withDefault(process.env.SHOP_CONTACT_WHATSAPP, SHOP_CONTACT_WHATSAPP);
  const shopPostal = customPostal
    ? { text: customPostal, isDefault: false }
    : withDefault(process.env.SHOP_POSTAL_CODE, SHOP_POSTAL_CODE);
  const r2Bucket = withDefault(process.env.R2_BUCKET_NAME, "kaos-kami-assets");

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6 max-w-6xl mx-auto font-sans text-xs">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4 pb-4 border-b border-border-subtle">
        <div>
          <div className="flex items-center gap-2 text-brand-accent text-xs font-bold uppercase tracking-wider mb-1">
            <Settings size={15} />
            <span>Konfigurasi &amp; Kontrol Website</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-text-primary">
            Pengaturan &amp; Kontrol Fitur
          </h1>
          <p className="text-text-muted text-xs mt-1">
            Kontrol fitur website, identitas workshop Makassar, kesehatan integrasi, dan log aktivitas admin.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/admin"
            className="py-2 px-3.5 rounded-xl bg-surface border border-border-subtle hover:border-brand-accent text-text-primary font-semibold text-xs flex items-center gap-1.5 transition"
          >
            <LayoutDashboard size={14} />
            <span>Ringkasan</span>
          </Link>
          <Link
            href="/admin/orders"
            className="py-2 px-3.5 rounded-xl bg-brand-accent text-canvas font-bold text-xs flex items-center gap-1.5 shadow-xs hover:opacity-95 transition"
          >
            <ShoppingBag size={14} />
            <span>Pesanan</span>
          </Link>
        </div>
      </div>

      {/* Kontrol Fitur & Kebijakan Website */}
      <WebsiteFeatureControls
        initialConfig={{
          maintenanceMode: configMap.get("maintenance_mode") === "true" ? "true" : "false",
          studio3dEnabled: configMap.get("studio_3d_enabled") === "false" ? "false" : "true",
          expressSlaEnabled: configMap.get("express_sla_enabled") === "false" ? "false" : "true",
          announcementActive: configMap.get("announcement_active") === "false" ? "false" : "true",
          announcementText: configMap.get("announcement_text") ?? "",
          flatOuterShippingIdr: configMap.get("flat_outer_shipping_idr") || "25000",
          maxDesignsPerUser: configMap.get("max_designs_per_user") || "30",
        }}
      />

      {/* Identitas Workshop & Monitoring Integrasi Live */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-4 sm:p-5 rounded-2xl bg-surface border border-border-subtle space-y-3">
          <div className="flex items-center justify-between border-b border-border-subtle/50 pb-2.5">
            <h3 className="font-bold text-xs text-text-primary uppercase tracking-wider flex items-center gap-2">
              <MapPin size={15} className="text-brand-accent" />
              <span>Identitas Workshop Makassar</span>
            </h3>
            <EditShopConfigModal
              initialConfig={{
                shopAddress: shopAddress.text,
                shopWhatsapp: shopWa.text,
                shopPostalCode: shopPostal.text,
              }}
            />
          </div>

          <div className="space-y-2">
            <div className="p-2.5 rounded-xl bg-canvas border border-border-subtle/70">
              <span className="text-[10px] text-text-muted font-bold uppercase tracking-wider block mb-0.5">
                Alamat Workshop &amp; Titik Pickup
              </span>
              <p className="text-xs text-text-primary leading-snug font-sans">
                {shopAddress.text}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-xl bg-canvas border border-border-subtle/70">
                <span className="text-[10px] text-text-muted block">WhatsApp CS</span>
                <span className="font-bold text-text-primary font-mono text-xs truncate block mt-0.5">
                  +{shopWa.text}
                </span>
              </div>
              <div className="p-2.5 rounded-xl bg-canvas border border-border-subtle/70">
                <span className="text-[10px] text-text-muted block">Kode Pos / Wilayah</span>
                <span className="font-bold text-text-primary font-mono text-xs block mt-0.5">
                  {shopPostal.text} (Kec. Tallo)
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] px-1 text-text-muted pt-1">
              <span>GPS: <strong className="font-mono text-text-primary">{SHOP_LAT}, {SHOP_LON}</strong></span>
              <span>Bucket: <strong className="font-mono text-text-primary">{r2Bucket.text}</strong></span>
            </div>
          </div>
        </div>

        <SystemHealthMonitor />
      </div>

      {/* Pengaturan QRIS Mandiri (DANA Bisnis + MacroDroid + Kode Unik Diskon) */}
      <QrisMandiriSettingsCard />

      {/* Audit Trail & Log Riwayat Aktivitas Toko */}
      <ActivityLogTrigger />
    </div>
  );
}
