/** Erro de negócio com status HTTP e mensagem segura para o usuário (pt-BR). */
export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "ERRO",
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Registro") => new AppError(404, `${what} não encontrado.`, "NAO_ENCONTRADO");
export const forbidden = (msg = "Você não tem permissão para esta ação.") => new AppError(403, msg, "SEM_PERMISSAO");
export const badRequest = (msg: string, details?: unknown) => new AppError(400, msg, "INVALIDO", details);
export const conflict = (msg: string) => new AppError(409, msg, "CONFLITO");
