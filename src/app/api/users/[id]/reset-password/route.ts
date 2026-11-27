import { route } from "@/server/http";
import { resetMemberPassword } from "@/server/services/accounts";

export const POST = route<{ id: string }>(async ({ session, params }) => resetMemberPassword(session, params.id), { blockDemo: true });
