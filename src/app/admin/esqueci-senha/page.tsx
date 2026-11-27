import { mailMode } from "@/server/mail/adapter";
import { AdminForgotForm } from "./AdminForgotForm";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin · Esqueci minha senha", robots: { index: false, follow: false } };

export default function AdminEsqueciSenha() {
  return <AdminForgotForm mailReady={mailMode() === "REAL"} />;
}
