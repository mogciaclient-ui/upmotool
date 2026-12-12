import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { proxy } from "../proxy";
import { contentSecurityPolicy } from "../lib/content-security-policy.mjs";

test("production CSP disallows inline scripts and eval, development exception stays explicit", () => {
  const policy = contentSecurityPolicy("A".repeat(32), false);
  const scripts = policy
    .split(";")
    .find((s: string) => s.trim().startsWith("script-src "))!;
  assert.doesNotMatch(scripts, /unsafe-inline|unsafe-eval/);
  assert.match(policy, /script-src-attr 'none'/);
  assert.match(policy, /style-src-attr 'unsafe-inline'/);
  assert.match(contentSecurityPolicy("A".repeat(32), true), /unsafe-eval/);
  assert.throws(() => contentSecurityPolicy("malicious' nonce", false));
});
test("proxy generates fresh nonce and overwrites attacker supplied headers", () => {
  const request = new NextRequest("http://localhost/", {
    headers: {
      "x-nonce": "attacker",
      "Content-Security-Policy": "script-src *",
    },
  });
  const first = proxy(request),
    second = proxy(request);
  const policy = first.headers.get("Content-Security-Policy")!;
  assert.notEqual(policy, second.headers.get("Content-Security-Policy"));
  assert.equal(
    first.headers.get("x-middleware-request-content-security-policy"),
    policy,
  );
  assert.notEqual(
    first.headers.get("x-middleware-request-x-nonce"),
    "attacker",
  );
  assert.match(first.headers.get("Cache-Control")!, /no-store/);
});
