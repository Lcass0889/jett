import { route, body } from "@/server/http";
import { z } from "zod";
import { platformOverview, runPlatformCommand } from "@/server/billing/platform";

/** Painel da plataforma (só e-mails em PLATFORM_ADMIN_EMAILS). */
export const GET = route(async ({ session }) => platformOverview(session));

export const POST = route(async ({ req, session }) => runPlatformCommand(session, await body(req, z.unknown())), { allowLocked: true });
