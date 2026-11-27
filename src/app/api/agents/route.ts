import { route, body } from "@/server/http";
import { agentCommand, runAgentCommand } from "@/server/agents/config";
import { agentsPageData } from "@/server/agents/insights";

export const GET = route(async ({ session }) => agentsPageData(session));

/** Um comando da Central de agentes por chamada (ligar, mudar modo, assunto, horário, exemplos…). */
export const POST = route(async ({ req, session }) => runAgentCommand(session, await body(req, agentCommand)));
