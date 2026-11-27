import type { Role } from "@/lib/constants";

/**
 * Matriz de permissões aplicada no servidor. Esconder botões na UI é apenas conveniência;
 * todo serviço chama `assertCan` com a função vinda da sessão do servidor.
 */
export const PERMISSIONS = {
  "rules:write": ["ADMIN"],
  "users:manage": ["ADMIN"],
  "billing:manage": ["ADMIN"],
  "privacy:manage": ["ADMIN", "GESTOR"],
  "privacy:erase": ["ADMIN"],
  "settings:write": ["ADMIN", "GESTOR"],
  "knowledge:write": ["ADMIN", "GESTOR"],
  "approvals:review": ["ADMIN", "GESTOR"],
  "inventory:costs": ["ADMIN", "GESTOR"],
  "inventory:write": ["ADMIN", "GESTOR"],
  "inventory:read": ["ADMIN", "GESTOR", "OPERADOR"],
  "orders:write": ["ADMIN", "GESTOR", "OPERADOR"],
  "orders:cancel": ["ADMIN", "GESTOR"],
  "receipts:write": ["ADMIN", "GESTOR", "OPERADOR"],
  "crm:write": ["ADMIN", "GESTOR", "OPERADOR"],
  "returns:approve": ["ADMIN", "GESTOR"],
  "conversations:write": ["ADMIN", "GESTOR", "OPERADOR"],
  "mail:write": ["ADMIN", "GESTOR", "OPERADOR"],
  "mail:approve": ["ADMIN", "GESTOR"],
  "audit:read": ["ADMIN", "GESTOR"],
  "pilot:write": ["ADMIN", "GESTOR"],
  "reports:read": ["ADMIN", "GESTOR", "OPERADOR"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
