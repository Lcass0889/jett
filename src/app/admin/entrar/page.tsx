import { redirect } from "next/navigation";
import { getAdminSession } from "@/server/admin/auth";
import { AdminLoginForm } from "./AdminLoginForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Entrar", robots: { index: false, follow: false } };

export default async function AdminEntrarPage({ searchParams }: { searchParams: Promise<{ trocada?: string }> }) {
  if (await getAdminSession()) redirect("/admin");
  const { trocada } = await searchParams;
  return <AdminLoginForm changed={!!trocada} />;
}
