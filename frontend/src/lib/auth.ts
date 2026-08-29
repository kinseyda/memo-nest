import Keycloak from "keycloak-js";
import { Capacitor } from "@capacitor/core";

const keycloakUrl = import.meta.env.VITE_KEYCLOAK_URL ?? "http://localhost:8180";
const keycloakRealm = import.meta.env.VITE_KEYCLOAK_REALM ?? "memo-nest";
const keycloakClientId =
  import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? "memo-nest-frontend";

export const keycloak = new Keycloak({
  url: keycloakUrl,
  realm: keycloakRealm,
  clientId: keycloakClientId,
});

const platform = Capacitor.getPlatform();
const isNative = platform === "android" || platform === "ios";
const nativeRedirectUri =
  platform === "ios" ? "capacitor://localhost/" : "https://localhost/";
const nativeOptions = isNative ? { redirectUri: nativeRedirectUri } : {};

let refreshTokenTimer: ReturnType<typeof setInterval> | undefined;

export async function initAuth(): Promise<boolean> {
  const authenticated = await keycloak.init({
    onLoad: "login-required",
    checkLoginIframe: false,
    pkceMethod: "S256",
    adapter: "default",
    ...nativeOptions,
  });

  if (authenticated && !refreshTokenTimer) {
    refreshTokenTimer = setInterval(() => {
      keycloak
        .updateToken(70)
        .catch(() => void keycloak.login(nativeOptions));
    }, 60_000);
  }

  return authenticated;
}