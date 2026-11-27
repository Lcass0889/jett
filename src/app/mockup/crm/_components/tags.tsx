"use client";

import { Badge } from "@/components/ui";

const TAG_TONE: Record<string, "purple" | "success" | "info" | "neutral"> = { VIP: "purple", Recorrente: "success", Novo: "info", Inativo: "neutral" };

export function TagBadges({ tags }: { tags: string[] }) {
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <Badge key={t} tone={TAG_TONE[t] ?? "neutral"} withIcon={false}>
          {t}
        </Badge>
      ))}
    </span>
  );
}
