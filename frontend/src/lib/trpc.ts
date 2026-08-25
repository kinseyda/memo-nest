import { createTRPCClient, httpBatchLink } from "@trpc/client";
import type { AppRouter } from "../../../shared/router";
import { keycloak } from "./auth";

const backendUrl =
  import.meta.env.VITE_BACKEND_URL ?? "http://localhost:3000";

export const trpc = createTRPCClient<AppRouter>({
  links: [
    httpBatchLink({
      url: `${backendUrl}/trpc`,
      headers: () => {
        if (keycloak.authenticated && keycloak.token) {
          return { Authorization: `Bearer ${keycloak.token}` };
        }
        return {};
      },
    }),
  ],
});
