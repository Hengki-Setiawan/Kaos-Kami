import React from "react";
import { requirePageRoles } from "@/lib/security/authGuard";

export default async function AdminDeliveriesLayout({ children }: { children: React.ReactNode }) {
  await requirePageRoles(["ADMIN", "SUPER_ADMIN", "COURIER"]);
  return <>{children}</>;
}
