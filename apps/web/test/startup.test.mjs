import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Runs the real register() of instrumentation.ts in a separate process.
// Next.js itself is not started.
function start(env) {
  const script = `
    const { register } = await import("./instrumentation.ts");
    await register();
    console.log("started");
  `;

  return spawnSync(
    process.execPath,
    ["--import", "./test/resolve-ts.mjs", "--input-type=module", "-e", script],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      env: { PATH: process.env.PATH, NEXT_RUNTIME: "nodejs", ...env },
      encoding: "utf8",
    },
  );
}

const valid = {
  NODE_ENV: "production",
  INTERNAL_PROXY_SECRET: "a".repeat(40),
  WEB_EDGE_SECRET: "b".repeat(40),
  WEB_TRUSTED_PROXY_HOPS: "1",
};

test("production starts with a valid configuration", () => {
  const result = start(valid);

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /started/);
});

test("production refuses to start with a missing or invalid value", () => {
  const cases = [
    ["INTERNAL_PROXY_SECRET", undefined],
    ["INTERNAL_PROXY_SECRET", "short"],
    ["WEB_EDGE_SECRET", undefined],
    ["WEB_EDGE_SECRET", "has a space ".repeat(4)],
    ["WEB_EDGE_SECRET", valid.INTERNAL_PROXY_SECRET],
    ["WEB_TRUSTED_PROXY_HOPS", undefined],
    ["WEB_TRUSTED_PROXY_HOPS", "0"],
    ["WEB_TRUSTED_PROXY_HOPS", "11"],
  ];

  for (const [name, value] of cases) {
    const env = { ...valid, [name]: value };
    if (value === undefined) delete env[name];
    const result = start(env);

    assert.equal(result.status, 1, `${name}=${value}`);
    assert.match(result.stderr, new RegExp(name));
    assert.doesNotMatch(result.stdout, /started/);
  }
});

test("development starts without any of them", () => {
  assert.equal(start({ NODE_ENV: "development" }).status, 0);
});
