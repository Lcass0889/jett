import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { ChangePasswordForm } from "./ChangePasswordForm";

export const metadata = { title: "Trocar senha" };
export const dynamic = "force-dynamic";

export default async function ChangePasswordPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  return <ChangePasswordForm firstAccess={s.mustChangePassword} name={s.userName.split(" ")[0]} />;
}
