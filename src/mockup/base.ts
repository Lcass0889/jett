/**
 * Endereço base da demonstração. "/mockup" é a versão atual; "/mockup-unslop", "/mockup-impeccable" e "/mockup-jett" são versões
 * separadas com outro acabamento (skills unslop; impeccable + Emil Kowalski; identidade Jett em azul). As mesmas telas servem as duas: o layout de cada
 * rota define a base antes de desenhar as telas, e os links montados com `${B}/...` seguem nela.
 */
export let B = "/mockup";

export function setMockBase(base: string) {
  if (typeof window !== "undefined") B = base;
}

/** Ajusta links guardados nos dados (notificações, tarefas) para a versão aberta agora. */
export function withBase(href: string) {
  return href.replace(/^\/mockup(-unslop|-impeccable|-jett)?(?=\/|\?|$)/, B);
}
