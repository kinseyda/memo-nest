import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AuthenticatedUser } from "../../shared/trpc.js";

const keycloakIssuers = (
  process.env.KEYCLOAK_ISSUER ?? "http://localhost:8180/realms/memo-nest"
)
  .split(",")
  .map((issuer) => issuer.trim())
  .filter(Boolean);
const keycloakJwksUrl =
  process.env.KEYCLOAK_JWKS_URL ??
  `${keycloakIssuers[0]}/protocol/openid-connect/certs`;
const keycloakAudience =
  process.env.KEYCLOAK_AUDIENCE ?? "memo-nest-frontend";

const jwks = createRemoteJWKSet(new URL(keycloakJwksUrl));

export async function verifyAccessToken(
  token: string
): Promise<AuthenticatedUser> {
  const { payload } = await jwtVerify(token, jwks, {
    issuer: keycloakIssuers,
    audience: keycloakAudience,
  });
  if (typeof payload.sub !== "string") {
    throw new Error("Token is missing the sub claim");
  }
  return payload as unknown as AuthenticatedUser;
}