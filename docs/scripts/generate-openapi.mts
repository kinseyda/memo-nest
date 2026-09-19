// Regenerates docs/public/openapi.json from the tRPC app router. The contract
// lives in shared/ (router.ts + schemas.ts); running this script after any
// change to those files keeps the OpenAPI spec in sync. The pre-commit hook
// (git-hooks/pre-commit) invokes this automatically when shared/ changes.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FileStore } from "../../shared/fileStore.js";
import { createAppRouter } from "../../shared/router.js";
import { isAuthed } from "../../shared/trpc.js";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.resolve(scriptDir, "../public/openapi.json");

const rootPkg = JSON.parse(
  await readFile(path.resolve(scriptDir, "../../package.json"), "utf8"),
) as { version: string };

// The router is built without touching storage: its procedures are introspected
// (never called), so a stub is all the deps need to be.
const appRouter = createAppRouter({ storage: undefined as unknown as FileStore });

type ProcedureDef = {
  type: "query" | "mutation" | "subscription";
  inputs: unknown[];
  output?: unknown;
  middlewares?: unknown[];
};

// Strip the Standard Schema marker zod attaches to every toJSONSchema result.
function toSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== "object") return schema ?? {};
  const { "~standard": _standard, ...json } = schema as Record<string, unknown>;
  return json;
}

function toJsonSchema(schema: unknown, io: "input" | "output"): Record<string, unknown> {
  const json = toSchema(schema);
  return { ...(json as Record<string, unknown>) };
}

function inputJsonSchema(proc: ProcedureDef): Record<string, unknown> | undefined {
  const raw = proc.inputs[0];
  if (!raw || typeof (raw as { toJSONSchema?: unknown }).toJSONSchema !== "function") {
    return undefined;
  }
  return toJsonSchema((raw as { toJSONSchema(t: unknown): unknown }).toJSONSchema({ reused: "inline", io: "input" }), "input");
}

function outputJsonSchema(proc: ProcedureDef): Record<string, unknown> {
  const raw = proc.output;
  if (!raw || typeof (raw as { toJSONSchema?: unknown }).toJSONSchema !== "function") {
    return {};
  }
  return toJsonSchema((raw as { toJSONSchema(t: unknown): unknown }).toJSONSchema({ reused: "inline", io: "output" }), "output");
}

function errorSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: {
      error: {
        type: "object",
        properties: { json: { type: "object" } },
      },
    },
  };
}

const paths: Record<string, unknown> = {};

for (const name of Object.keys(appRouter._def.procedures).sort()) {
  const proc = appRouter._def.procedures[name] as ((opts: never) => unknown) & {
    _def: ProcedureDef;
  };
  const def = proc._def;

  const inputSchema = inputJsonSchema(def);
  const outputSchema = outputJsonSchema(def);
  // Optional-wrapped inputs are valid without a request body.
  const firstInput = def.inputs[0] as { _zod?: { def?: { type?: string } } } | undefined;
  const optionalInput =
    inputSchema !== undefined && firstInput?._zod?.def?.type === "optional";
  const isProtected =
  Array.isArray(def.middlewares) &&
  // `isAuthed` is a middleware builder whose `_middlewares` array holds the raw
  // function that `.use()` appends to protected procedures.
  def.middlewares.includes((isAuthed._middlewares as unknown[])[0]);

  const operation: Record<string, unknown> = {
    operationId: name,
    tags: [name.includes(".") ? name.split(".")[0] : "api"],
    "x-trpc-type": def.type,
    security: isProtected ? [{ bearerAuth: [] }] : [],
    requestBody: inputSchema
      ? {
          required: !optionalInput,
          content: { "application/json": { schema: inputSchema } },
        }
      : undefined,
    responses: {
      "200": {
        description: "Successful response.",
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                result: {
                  type: "object",
                  properties: { data: outputSchema },
                  required: ["data"],
                },
              },
              required: ["result"],
            },
          },
        },
      },
      ...(isProtected
        ? { "401": { description: "Authentication required.", content: { "application/json": { schema: errorSchema() } } } }
        : {}),
    },
  };

  if (!operation.requestBody) delete operation.requestBody;

  // tRPC exposes one HTTP endpoint; each procedure is invoked as a POST with
  // the JSON body documented above (queries also use POST, per the tRPC mk).
  paths[`/trpc/${name}`] = { post: operation };
}

const spec = {
  openapi: "3.1.0",
  info: {
    title: "MemoNest API",
    version: rootPkg.version,
  },
  servers: [{ url: "http://localhost:3000" }],
  // tRPC exposes a single /trpc HTTP endpoint (batched JSON-RPC); each
  // documented path is the semantic, single-call form of one procedure.
  "x-trpc-endpoint": "/trpc",
  paths,
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer" },
    },
  },
};

await mkdir(path.dirname(outFile), { recursive: true });
await writeFile(outFile, `${JSON.stringify(spec, null, 2)}\n`, "utf8");
console.log(`OpenAPI spec written to ${path.relative(process.cwd(), outFile)}`);