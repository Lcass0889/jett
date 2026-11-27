import { route, body } from "@/server/http";
import { updatePrivacyRequest, updateRequestInput } from "@/server/services/privacy";

export const PUT = route<{ id: string }>(async ({ req, session, params }) => updatePrivacyRequest(session, params.id, await body(req, updateRequestInput)));
