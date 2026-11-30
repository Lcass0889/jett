/** Modelos de IA que a equipe do Jett pode escolher no painel /admin. O primeiro é o padrão. */
export const AI_MODEL_OPTIONS = [
  { value: "claude-haiku-5-5", label: "Claude Haiku 5.5 — rápido e barato" },
  { value: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — mais caprichado" },
  { value: "claude-opus-5-5", label: "Claude Opus 5.5 — o mais inteligente e caro" },
] as const;
export const DEFAULT_AI_MODEL: string = AI_MODEL_OPTIONS[0].value;
export const isAiModel = (m: string) => AI_MODEL_OPTIONS.some((o) => o.value === m);
