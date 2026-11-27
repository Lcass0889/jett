import { route, body } from "@/server/http";
import { listMembers } from "@/server/services/admin";
import { addMember, memberInput } from "@/server/services/accounts";

export const GET = route(async ({ session }) => listMembers(session));

export const POST = route(async ({ req, session }) => addMember(session, await body(req, memberInput)), { blockDemo: true });
