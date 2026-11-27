"use client";

import { Badge } from "@/components/ui";
import { FULFILLMENT_LABEL, ORDER_STATUS_LABEL } from "@/lib/constants";

export function OrderStatusBadge({ status }: { status: string }) {
  const tone = status === "CONFIRMED" ? "success" : status === "CANCELLED" ? "danger" : "neutral";
  return <Badge tone={tone}>{ORDER_STATUS_LABEL[status] ?? status}</Badge>;
}

export function FulfillmentBadge({ status }: { status: string }) {
  const tone = status === "CONCLUIDO" ? "success" : status === "ENVIADO" || status === "EM_PREPARACAO" ? "info" : "neutral";
  return (
    <Badge tone={tone} withIcon={false}>
      {FULFILLMENT_LABEL[status] ?? status}
    </Badge>
  );
}
