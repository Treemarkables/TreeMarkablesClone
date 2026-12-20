/**
 * Run: npx tsx --test server/customerChaseRoutes.test.ts
 *
 * API auth: chase settings and preview refuse callers with no session.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";

process.env.DATABASE_URL ??= "postgres://inflow:inflow@127.0.0.1:5432/inflow_unused";

const { registerCustomerChaseRoutes } = await import("./customerChaseRoutes.ts");

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as express.Request & { session: Record<string, unknown> }).session = {};
    next();
  });
  registerCustomerChaseRoutes(app);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
}

describe("customer chase API", () => {
  it("rejects preview and settings without a session", async () => {
    await withServer(async (base) => {
      const preview = await fetch(`${base}/api/customer-chase/preview`);
      const settings = await fetch(`${base}/api/customer-chase/settings`);
      const save = await fetch(`${base}/api/customer-chase/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quoteFollowUpsEnabled: true }),
      });
      assert.equal(preview.status, 401);
      assert.equal(settings.status, 401);
      assert.equal(save.status, 401);
      const body = await preview.json() as { success: boolean };
      assert.equal(body.success, false);
    });
  });
});
