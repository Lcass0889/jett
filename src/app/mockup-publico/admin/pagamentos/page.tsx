"use client";

import { useMock } from "@/mockup/store";
import { useQueryParam } from "@/mockup/hooks";
import { paymentRows } from "@/mockup/admin";
import { PaymentsView } from "@/app/admin/(painel)/pagamentos/PaymentsView";
import { DemoAdminFrame } from "../_demo";

export default function DemoAdminPagamentos() {
  const { state } = useMock();
  const [status] = useQueryParam("situacao", "PENDENTES");
  return (
    <DemoAdminFrame>
      <PaymentsView rows={paymentRows(state, status)} status={status} />
    </DemoAdminFrame>
  );
}
