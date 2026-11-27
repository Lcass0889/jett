"use client";

import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { storeRows } from "@/mockup/admin";
import { StoresView } from "@/app/admin/(painel)/lojas/StoresView";
import { DemoAdminFrame } from "../_demo";

export default function DemoAdminLojas() {
  const { state } = useMock();
  const [q] = useQueryParam("q", "");
  const [status] = useQueryParam("situacao", "");
  return (
    <DemoAdminFrame>
      <StoresView rows={storeRows(state, { q, status })} q={q} status={status} demo={false} />
    </DemoAdminFrame>
  );
}
