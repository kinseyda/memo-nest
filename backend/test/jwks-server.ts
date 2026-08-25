import { createServer, type Server } from "node:http";
import { generateKeyPair, exportJWK, SignJWT } from "jose";

export interface TestJwks {
  issuer: string;
  audience: string;
  url: string;
  sign(payload: Record<string, unknown>): Promise<string>;
  close(): Promise<void>;
}

export async function startTestJwks(
  overrides: Partial<Pick<TestJwks, "issuer" | "audience">> = {}
): Promise<TestJwks> {
  const { publicKey, privateKey } = await generateKeyPair("RS256", {
    extractable: true,
  });
  const kid = "test-key-1";
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid,
    alg: "RS256",
    use: "sig",
  };

  const server: Server = createServer((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Failed to bind test JWKS server");
  }

  return {
    issuer: overrides.issuer ?? "http://localhost:8180/realms/memo-nest",
    audience: overrides.audience ?? "memo-nest-frontend",
    url: `http://127.0.0.1:${address.port}`,
    async sign(payload) {
      return new SignJWT(payload)
        .setProtectedHeader({ alg: "RS256", kid })
        .sign(privateKey);
    },
    close() {
      return new Promise((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    },
  };
}
