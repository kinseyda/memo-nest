import Keycloak from "keycloak-js";

const keycloakUrl = import.meta.env.VITE_KEYCLOAK_URL ?? "http://localhost:8180";
const keycloakRealm = import.meta.env.VITE_KEYCLOAK_REALM ?? "memo-nest";
const keycloakClientId =
  import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? "memo-nest-frontend";

export const keycloak = new Keycloak({
  url: keycloakUrl,
  realm: keycloakRealm,
  clientId: keycloakClientId,
});

let refreshTokenTimer: ReturnType<typeof setInterval> | undefined;

export async function initAuth(): Promise<boolean> {
  const authenticated = await keycloak.init({
    onLoad: "login-required",
    checkLoginIframe: false,
    pkceMethod: "S256",
  });

  if (authenticated && !refreshTokenTimer) {
    refreshTokenTimer = setInterval(() => {
      keycloak
        .updateToken(70)
        .catch(() => void keycloak.login());
    }, 60_000);
  }

  return authenticated;
}
