import { spawnSync } from "node:child_process";

const endpoints = [
  "http://localhost:8180/realms/memo-nest/.well-known/openid-configuration",
  "http://localhost:3000/health",
  "http://localhost:8080",
];

const up = spawnSync("docker", ["compose", "up", "-d"], {
  stdio: "inherit",
  shell: true,
});
console.log(`[stack-up] docker compose up exit=${up.status}`);
if (up.status !== 0) {
  process.exit(up.status ?? 1);
}

const deadline = Date.now() + 4 * 60 * 1000;
while (Date.now() < deadline) {
  try {
    const responses = await Promise.all(
      endpoints.map((url) =>
        fetch(url, { signal: AbortSignal.timeout(3000) })
      )
    );
    const pending = endpoints.filter((_, i) => !responses[i].ok);
    if (pending.length === 0) {
      console.log("[stack-up] stack ready");
      process.exit(0);
    }
    console.log(`[stack-up] waiting for: ${pending.join(", ")}`);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.log(`[stack-up] waiting (${reason.trim()})`);
  }
  await new Promise((resolve) => setTimeout(resolve, 3000));
}

console.error("MemoNest stack did not become ready in time");
process.exit(1);
