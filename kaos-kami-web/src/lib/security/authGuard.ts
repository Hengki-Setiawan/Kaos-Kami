import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { isDevOrTest } from "@/lib/envMode";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

/** Baca role terkini dari DB agar perubahan role (mis. demote admin) berlaku langsung meski cookieCache 5 menit aktif. */
export async function resolveFreshRole(userId: string, cachedRole?: string | null): Promise<string> {
  const fallback = cachedRole || "CUSTOMER";
  try {
    if (typeof db?.query?.User?.findFirst !== "function") return fallback;
    const row = await db.query.User.findFirst({
      where: (t, { eq }) => eq(t.id, userId),
      columns: { role: true },
    });
    if (row?.role) return row.role;
    // Di mode dev/test dengan cookie dev-session, izinkan fallback bila row tak ada di DB lokal.
    return isDevOrTest() ? fallback : "CUSTOMER";
  } catch {
    return fallback;
  }
}

/**
 * Validates that a user is currently logged in.
 * Returns the authenticated user or null.
 */
export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  try {
    const hdrs = await headers();
    const session = await auth.api.getSession({ headers: hdrs as any });
    if (!session || !session.user) return null;

    const freshRole = await resolveFreshRole(session.user.id, (session.user as any).role);
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: freshRole,
    };
  } catch (error) {
    return null;
  }
}

/**
 * Enforces that the current user has one of the required roles.
 * Throws an error or returns false if unauthorized.
 */
export async function assertRole(allowedRoles: string[]): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new Error("Unauthorized: Silakan login terlebih dahulu");
  }

  if (!allowedRoles.includes(user.role)) {
    throw new Error("Forbidden: Anda tidak memiliki akses ke fitur ini");
  }

  return user;
}

/**
 * Enforces Row-Level Security (RLS) / Anti-IDOR:
 * Ensures the resource belongs to the current user, OR the user is an ADMIN.
 * PRODUCTION_STAFF SENGAJA DIKELUARKAN (Sep 2026): staf produksi hanya boleh
 * akses antrean via /api/admin/production-tasks (RBAC sendiri:
 * assigned/unassigned), BUKAN keranjang/desain/order milik user lain via
 * helper ini (cart, mobile sync, notifications, cancel). ADMIN/SUPER_ADMIN
 * tetap bypass untuk dukungan pelanggan.
 */
export async function assertResourceOwnerOrAdmin(resourceUserId: string): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    throw new Error("Unauthorized: Silakan login terlebih dahulu");
  }

  const isAdmin = ["ADMIN", "SUPER_ADMIN"].includes(user.role);
  if (!isAdmin && user.id !== resourceUserId) {
    throw new Error("Forbidden: Anda tidak berhak mengakses data pengguna lain");
  }

  return user;
}

/** Server Component page-level RBAC gate (fresh role dari DB, redirect jika tidak berhak). */
export async function requirePageRoles(allowedRoles: string[]): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user || !allowedRoles.includes(user.role)) {
    redirect("/?denied=admin");
  }
  return user;
}
