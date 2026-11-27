"use client";

import { useState } from "react";

export function UnsubscribeButton({ token }: { token: string }) {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  if (state === "done") return <p className="mt-4 text-sm font-medium text-ok">Pronto: você não recebe mais e-mails promocionais desta loja.</p>;
  return (
    <>
      <button
        disabled={state === "loading"}
        onClick={async () => {
          setState("loading");
          const r = await fetch(`/api/public/unsubscribe/${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
          setState(r?.ok ? "done" : "error");
        }}
        className="mt-5 h-10 w-full rounded-lg bg-brand text-sm font-medium text-white disabled:opacity-50"
      >
        {state === "loading" ? "Confirmando…" : "Não quero mais receber"}
      </button>
      {state === "error" && <p className="mt-2 text-sm text-bad">Não foi possível concluir. Tente de novo em instantes.</p>}
    </>
  );
}
