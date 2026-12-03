import React from "react";
import { requirePageRoles } from "@/lib/security/authGuard";

export default async function AdminLaporanLayout({ children }: { children: React.ReactNode }) {
  await requirePageRoles(["ADMIN", "SUPER_ADMIN"]);
  return <>{children}</>;
}
