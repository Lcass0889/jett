/** Regras de senha e geração de senhas temporárias (sem dependência do runtime do Next; usado também por scripts). */
import { randomInt } from "node:crypto";

// sem caracteres ambíguos (0/O, 1/l/I)
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Senha temporária legível, ex.: "k7Pm-x3Qa-9vTr" (~71 bits). Mostrada uma única vez para quem a gerou. */
export function generateTempPassword() {
  const part = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${part()}-${part()}-${part()}`;
}

/** Limite de tamanho (cabe gerador de senhas e chave aleatória longa). */
export const PASSWORD_MAX = 512;
export const PASSWORD_MAX_MSG = `A senha pode ter no máximo ${PASSWORD_MAX} caracteres.`;

const COMMON = ["12345678", "123456789", "1234567890", "senha123", "password", "qwerty123", "xiters123", "abcdefgh", "11111111", "00000000"];

/** Retorna a mensagem de erro, ou null se a senha for aceitável. */
export function passwordProblem(pw: string, ctx: { email?: string; name?: string } = {}): string | null {
  if (pw.length < 10) return "A senha precisa ter pelo menos 10 caracteres.";
  if (pw.length > PASSWORD_MAX) return PASSWORD_MAX_MSG;
  const lower = pw.toLowerCase();
  if (COMMON.some((c) => lower.includes(c))) return "Essa senha é muito comum. Escolha outra.";
  if (/^(.)\1+$/.test(pw)) return "A senha não pode repetir um único caractere.";
  const local = ctx.email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return "A senha não pode conter o seu e-mail.";
  // senha longa (ex.: chave aleatória de gerador) já é forte só pelo tamanho, mesmo sem misturar tipos
  if (pw.length < 20 && (!/[a-zA-Z]/.test(pw) || !/[^a-zA-Z]/.test(pw))) return "Misture letras com números ou símbolos (ou use 20 caracteres ou mais).";
  return null;
}
