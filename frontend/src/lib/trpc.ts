import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "../../../shared/router";
import { backendUrl } from "./auth";

// supertokens-web-js patches fetch, so the Authorization header for this host
// is attached (and refreshed) automatically; no manual header wiring needed.
export const trpc = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: `${backendUrl}/trpc` })],
});