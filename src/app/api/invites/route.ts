import { route, body } from "@/server/http";
import { memberInput } from "@/server/services/accounts";
import { inviteMember, listInvites } from "@/server/services/invites";

export const GET = route(async ({ session }) => listInvites(session));

export const POST = route(async ({ req, session }) => inviteMember(session, await body(req, memberInput)), { blockDemo: true });
