/**
 * Run:
 *   DATABASE_URL=postgresql://inflow:inflow@127.0.0.1:5432/inflow_test \
 *   DATABASE_DRIVER=pg TEST_BASE_URL=http://localhost:5000 \
 *   npx tsx --test server/unansweredAlertApi.test.ts
 *
 * Skips when the local demo server is not reachable.
 */
import { describe, it, before } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.TEST_BASE_URL || "http://localhost:5000";

async function login(email: string, password: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `login failed for ${email}: ${res.status}`);
  const raw = typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("set-cookie") || ""];
  const cookie = raw
    .map((part) => part.split(";")[0].trim())
    .filter((part) => part.includes("=") && !part.endsWith("="))
    .join("; ");
  assert.ok(cookie, "expected a session cookie");
  return cookie;
}

async function preview(cookie: string) {
  const res = await fetch(`${BASE}/api/unanswered-alerts/preview`, {
    method: "POST",
    headers: { cookie },
  });
  const body = await res.json();
  return { res, body };
}

describe("unanswered alerts API", () => {
  let serverUp = false;

  before(async () => {
    try {
      const res = await fetch(`${BASE}/api/health`);
      serverUp = res.ok || res.status === 404;
      if (!serverUp) {
        const home = await fetch(BASE);
        serverUp = home.ok;
      }
    } catch {
      serverUp = false;
    }
  });

  it("Check Now lists this tenant's unanswered items and does not send", async (t) => {
    if (!serverUp) {
      t.skip("local server is not running");
      return;
    }
    const cookie = await login("alex@harbourtrees.test", "demo1234");
    const { res, body } = await preview(cookie);
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.dryRun, true);
    assert.equal(body.data.sent, false);
    const titles = (body.data.items as Array<{ title: string }>).map((item) => item.title);
    assert.ok(titles.some((title) => title.includes("Pat Ngata")), titles.join(", "));
    assert.ok(titles.some((title) => title.includes("021 555 0101")), titles.join(", "));
    assert.ok(titles.some((title) => title.includes("Riley Chen")), titles.join(", "));
    assert.ok(titles.some((title) => title.includes("Morgan Field")), titles.join(", "));
    assert.equal(titles.some((title) => title.includes("answered already")), false);
    assert.equal(titles.some((title) => title.includes("Closed enquiry")), false);
    assert.equal(titles.some((title) => title.includes("newsletter")), false);
    assert.equal(titles.some((title) => title.includes("Other tenant")), false);
    assert.equal(titles.some((title) => title.includes("Other Lead")), false);
  });

  it("does not leak another tenant's unanswered items", async (t) => {
    if (!serverUp) {
      t.skip("local server is not running");
      return;
    }
    const cookie = await login("blair@other.test", "demo1234");
    const { res, body } = await preview(cookie);
    assert.equal(res.status, 200);
    const titles = (body.data.items as Array<{ title: string }>).map((item) => item.title);
    assert.ok(titles.some((title) => title.includes("Other tenant") || title.includes("Other Lead")), titles.join(", "));
    assert.equal(titles.some((title) => title.includes("Pat Ngata")), false);
    assert.equal(titles.some((title) => title.includes("Morgan Field")), false);
  });
});
