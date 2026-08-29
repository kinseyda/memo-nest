import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CapacitorConfig } from "@capacitor/cli";

const KEYCLOAK_URL_KEY = "VITE_KEYCLOAK_URL";

function keycloakHosts(): string[] {
  const hosts = new Set<string>();
  for (const envFile of [".env.android", ".env.ios"]) {
    const envPath = resolve(process.cwd(), envFile);
    if (!existsSync(envPath)) continue;
    const line = readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${KEYCLOAK_URL_KEY}=`));
    if (!line) continue;
    const match = /^[a-z]+:\/\/([^/:]+)/i.exec(
      line.slice(KEYCLOAK_URL_KEY.length + 1).trim(),
    );
    if (match) hosts.add(match[1]);
  }
  return hosts.size > 0 ? [...hosts] : ["localhost"];
}

const config: CapacitorConfig = {
  appId: "com.memonest.app",
  appName: "MemoNest",
  webDir: "dist",
  server: {
    androidScheme: "https",
    iosScheme: "capacitor",
    cleartext: true,
    allowNavigation: keycloakHosts(),
  },
  allowMixedContent: true,
};

export default config;