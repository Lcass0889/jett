import { AdminResetForm } from "./AdminResetForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Nova senha", robots: { index: false, follow: false } };

export default async function AdminRedefinirSenha({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AdminResetForm token={token ?? ""} />;
}
