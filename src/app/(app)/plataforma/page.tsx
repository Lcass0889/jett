import { redirect } from "next/navigation";

/** O painel da plataforma virou o painel de administração separado. */
export default function PlataformaPage() {
  redirect("/admin");
}
