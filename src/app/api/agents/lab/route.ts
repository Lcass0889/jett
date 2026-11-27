import { route } from "@/server/http";
import { clearLab, createLabConversation, listLabConversations } from "@/server/agents/lab";

export const GET = route(async ({ session }) => listLabConversations(session));
export const POST = route(async ({ session }) => createLabConversation(session));
export const DELETE = route(async ({ session }) => clearLab(session));
