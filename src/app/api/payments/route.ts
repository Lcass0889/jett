import { route, body } from "@/server/http";
import { paymentInput, registerSupplierPayment } from "@/server/services/purchases";

export const POST = route(async ({ req, session }) => registerSupplierPayment(session, await body(req, paymentInput)));
