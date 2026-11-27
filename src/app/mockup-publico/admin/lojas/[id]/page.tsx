"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMock } from "@/mockup/store";
import { storeDetail } from "@/mockup/admin";
import { StoreView } from "@/app/admin/(painel)/lojas/[id]/StoreView";
import { DemoAdminFrame, DEMO_ADMIN_BASE } from "../../_demo";

export default function DemoAdminLoja() {
  const { id } = useParams<{ id: string }>();
  const { state } = useMock();
  const d = storeDetail(state, id);
  return (
    <DemoAdminFrame>
      {d ? (
        <StoreView key={`${d.org.id}-${d.sub.status}`} d={d} />
      ) : (
        <p className="text-sm text-ink-3">
          Loja não encontrada.{" "}
          <Link href={`${DEMO_ADMIN_BASE}/lojas`} className="font-medium text-brand-700 underline">
            Voltar para as lojas
          </Link>
        </p>
      )}
    </DemoAdminFrame>
  );
}
