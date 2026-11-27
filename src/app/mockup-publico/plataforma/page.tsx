"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** O painel da plataforma virou o painel de administração (/mockup-publico/admin), igual ao sistema real. */
export default function PlataformaPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/mockup-publico/admin");
  }, [router]);
  return null;
}
