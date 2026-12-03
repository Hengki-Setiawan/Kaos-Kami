import React from "react";
import { requirePageRoles } from "@/lib/security/authGuard";

export default async function AdminProductionLayout({ children }: { children: React.ReactNode }) {
  await requirePageRoles(["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"]);
  return <>{children}</>;
}
