import { redirect } from "next/navigation";

export default function AdminDesignsRedirectPage() {
  redirect("/admin/laporan?tab=designs");
}
