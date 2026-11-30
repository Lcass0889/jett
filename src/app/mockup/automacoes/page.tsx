"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryParam } from "@/mockup/hooks";
import { B } from "@/mockup/base";

/** Automações agora ficam dentro de Agentes. Links antigos continuam funcionando. */
export default function AutomacoesRedirect() {
  const router = useRouter();
  const [a] = useQueryParam("a", "");
  const [tab] = useQueryParam("tab", "");
  useEffect(() => {
    const q = new URLSearchParams({ tab: "automacoes" });
    if (a) q.set("a", a);
    if (tab === "historico") q.set("ver", "historico");
    router.replace(`${B}/agentes?${q.toString()}`);
  }, [a, tab, router]);
  return null;
}
