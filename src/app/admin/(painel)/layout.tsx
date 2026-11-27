import { redirect } from "next/navigation";
import { getAdminSession } from "@/server/admin/auth";
import { prisma } from "@/server/db";
import { AdminShell } from "../_components/AdminShell";
import { ChangePassword } from "../_components/ChangePassword";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Admin", template: "%s · Admin Jett" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const a = await getAdminSession();
  if (!a) redirect("/admin/entrar");
  const pendingPayments = await prisma.invoice.count({ where: { status: { in: ["ABERTA", "VENCIDA"] } } });
  return (
    <AdminShell name={a.name} email={a.email} pendingPayments={pendingPayments}>
      {a.mustChangePassword ? <ChangePassword forced /> : children}
    </AdminShell>
  );
}
