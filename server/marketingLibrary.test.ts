import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express, { type Express, type Request } from "express";
import type { Server } from "node:http";
import { parseSince } from "@shared/marketingLibrary.ts";
import type { MarketingBrand } from "./marketingComposite.ts";
import { registerMarketingLibraryRoutes, type MarketingHttpDeps } from "./marketingLibraryRoutes.ts";
import {
  createMarketingItem,
  ensureLatestPair,
  type MarketingDeps,
  type MarketingJob,
  type MarketingRow,
} from "./marketingLibraryService.ts";

const brand: MarketingBrand = {
  companyName: "Harbour Trees",
  tagline: "Harbour Trees · Auckland",
  accentColor: "#1144aa",
  headerColor: "#102030",
  logo: null,
};

const job = (overrides: Partial<MarketingJob> = {}): MarketingJob => ({
  id: "job-1",
  businessId: "biz-a",
  jobNumber: "4131",
  title: "Tree removal",
  description: "Remove the leaning pine for Jon Smythh. Ring 021 555 0188.",
  address: "42 Ormond Road, Mangapapa, Gisborne 4010",
  lineItemDescriptions: [],
  beforePhotos: ["/objects/photos/before.jpg"],
  afterPhotos: ["/objects/photos/after.jpg"],
  ...overrides,
});

const block = {
  customerName: "Jon Smythh",
  phones: ["021 555 0188"],
  emails: ["jon@example.com"],
  streetAddress: "42 Ormond Road, Mangapapa, Gisborne 4010",
};

function memoryDeps(): MarketingDeps & { rows: MarketingRow[]; uploads: number; composed: number } {
  const rows: MarketingRow[] = [];
  const deps = {
    rows,
    uploads: 0,
    composed: 0,
    newId: () => `item-${rows.length + 1}`,
    async list(businessId, since) {
      return rows.filter((row) =>
        row.businessId === businessId && (since == null || row.updatedAt >= since),
      );
    },
    async findPair(businessId, beforeSourceUrl, afterSourceUrl) {
      return rows.find((row) =>
        row.businessId === businessId
        && row.beforeSourceUrl === beforeSourceUrl
        && row.afterSourceUrl === afterSourceUrl,
      ) ?? null;
    },
    async insert(row) {
      if (rows.some((existing) =>
        existing.businessId === row.businessId
        && existing.beforeSourceUrl === row.beforeSourceUrl
        && existing.afterSourceUrl === row.afterSourceUrl,
      )) {
        throw Object.assign(new Error("duplicate"), { code: "23505" });
      }
      const saved: MarketingRow = { ...row, createdAt: new Date("2026-12-18T01:00:00.000Z"), updatedAt: new Date("2026-12-18T01:00:00.000Z") };
      rows.push(saved);
      return saved;
    },
    async update(businessId, id, patch) {
      const row = rows.find((item) => item.businessId === businessId && item.id === id);
      if (!row) return null;
      Object.assign(row, patch, { updatedAt: new Date("2026-12-18T02:00:00.000Z") });
      return row;
    },
    async get(businessId, id) {
      return rows.find((item) => item.businessId === businessId && item.id === id) ?? null;
    },
    async loadBytes() {
      return Buffer.from("photo");
    },
    async uploadJpeg() {
      deps.uploads += 1;
      return `/objects/photos/copy-${deps.uploads}.jpg`;
    },
    async compose() {
      deps.composed += 1;
      return {
        sideBySide: Buffer.from("side"),
        stacked: Buffer.from("stack"),
        sideBySideSize: { width: 3240, height: 2220 },
        stackedSize: { width: 2160, height: 3516 },
      };
    },
  } satisfies MarketingDeps & { rows: MarketingRow[]; uploads: number; composed: number };
  return deps;
}

function listen(app: Express): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server: Server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("no port");
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done, reject) => {
          server.close((error) => (error ? reject(error) : done()));
        }),
      });
    });
  });
}

describe("marketing library generation", () => {
  it("stores a pair once, with a caption that leaves the customer out", async () => {
    const deps = memoryDeps();
    let prompted = "";
    deps.completeCaption = async (prompt) => {
      prompted = prompt;
      return JSON.stringify({ caption: "Tree removal in Mangapapa" });
    };
    const first = await createMarketingItem(deps, {
      job: job(),
      block,
      brand,
      before: { buffer: Buffer.from("before"), sourceUrl: "/objects/photos/before.jpg" },
      after: { buffer: Buffer.from("after"), sourceUrl: "/objects/photos/after.jpg" },
    });
    const second = await ensureLatestPair(deps, { job: job(), block, brand });
    assert.equal(first.created, true);
    assert.equal(first.row.caption, "Tree removal in Mangapapa");
    assert.equal(first.row.suburb, "Mangapapa");
    assert.equal(first.row.workType, "Tree removal");
    assert.equal(first.row.status, "new");
    assert.equal(JSON.stringify(first.row).includes("Jon Smythh"), false);
    assert.equal(JSON.stringify(first.row).includes("Ormond"), false);
    assert.equal(JSON.stringify(first.row).includes("021"), false);
    assert.equal(prompted.includes("Jon Smythh"), false);
    assert.equal(second.status, "exists");
    assert.equal(deps.composed, 1);
    assert.equal(deps.rows.length, 1);
  });
});

describe("GET /api/ops/marketing-library", () => {
  function appFor(rows: MarketingRow[]) {
    const deps: MarketingHttpDeps = {
      appUrl: "https://app.example",
      async resolveAccess(req: Request) {
        const header = req.header("authorization");
        if (header === "Bearer key-a") return { ok: true, businessId: "biz-a", canSetDailyRevenueTarget: true, via: "apiKey" };
        if (header === "Bearer key-b") return { ok: true, businessId: "biz-b", canSetDailyRevenueTarget: true, via: "apiKey" };
        const session = req.session as { employeeId?: string; businessId?: string } | undefined;
        if (session?.employeeId && session.businessId) {
          return { ok: true, businessId: session.businessId, canSetDailyRevenueTarget: true, via: "session" };
        }
        return { ok: false, status: 401, message: "Authentication required" };
      },
      async list(businessId, since) {
        return rows.filter((row) => row.businessId === businessId && (since == null || row.updatedAt >= since));
      },
      async setPhotoRole() {
        return { ok: false, status: 500, message: "not used" };
      },
      async editCaption() {
        return { ok: false, status: 500, message: "not used" };
      },
      async regenerateCaption() {
        return { ok: false, status: 500, message: "not used" };
      },
      async setStatus() {
        return { ok: false, status: 500, message: "not used" };
      },
    };
    const app = express();
    app.use(express.json());
    registerMarketingLibraryRoutes(app, deps);
    return app;
  }

  const sample = (businessId: string, id: string, updatedAt: string): MarketingRow => ({
    id,
    businessId,
    jobId: "job-1",
    jobNumber: "4131",
    workType: "Tree removal",
    suburb: "Mangapapa",
    caption: "Tree removal in Mangapapa",
    captionSource: "template",
    status: "new",
    sideBySideUrl: "/objects/photos/side.jpg",
    stackedUrl: "/objects/photos/stack.jpg",
    beforeOriginalUrl: "/objects/photos/before.jpg",
    afterOriginalUrl: "/objects/photos/after.jpg",
    beforeSourceUrl: "/objects/photos/before.jpg",
    afterSourceUrl: "/objects/photos/after.jpg",
    createdAt: new Date(updatedAt),
    updatedAt: new Date(updatedAt),
  });

  it("requires auth, stays inside the key's business, and accepts since", async () => {
    const rows = [
      sample("biz-a", "a1", "2026-12-01T00:00:00.000Z"),
      sample("biz-a", "a2", "2026-12-18T00:00:00.000Z"),
      sample("biz-b", "b1", "2026-12-18T00:00:00.000Z"),
    ];
    const server = await listen(appFor(rows));
    try {
      const open = await fetch(`${server.url}/api/ops/marketing-library`);
      assert.equal(open.status, 401);

      const other = await fetch(`${server.url}/api/ops/marketing-library`, {
        headers: { authorization: "Bearer key-b" },
      });
      const otherBody = await other.json() as { data: { items: Array<Record<string, unknown>> } };
      assert.equal(other.status, 200);
      assert.deepEqual(otherBody.data.items.map((item) => item.id), ["b1"]);

      const filtered = await fetch(`${server.url}/api/ops/marketing-library?since=2026-12-10T00:00:00.000Z`, {
        headers: { authorization: "Bearer key-a" },
      });
      const body = await filtered.json() as { success: boolean; data: { items: Array<Record<string, unknown>> } };
      assert.equal(filtered.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.items.length, 1);
      const item = body.data.items[0];
      assert.equal(item.jobId, "job-1");
      assert.equal(item.jobNumber, "4131");
      assert.equal(item.workType, "Tree removal");
      assert.equal(item.suburb, "Mangapapa");
      assert.equal(item.caption, "Tree removal in Mangapapa");
      assert.equal(item.status, "new");
      const images = item.images as Record<string, string>;
      assert.equal(images.sideBySide, "https://app.example/objects/photos/side.jpg");
      assert.equal(images.stacked, "https://app.example/objects/photos/stack.jpg");
      assert.equal(images.beforeOriginal, "https://app.example/objects/photos/before.jpg");
      assert.equal(images.afterOriginal, "https://app.example/objects/photos/after.jpg");
      const keys = Object.keys(item).sort();
      assert.deepEqual(keys, [
        "caption",
        "captionSource",
        "createdAt",
        "id",
        "images",
        "jobId",
        "jobNumber",
        "status",
        "suburb",
        "updatedAt",
        "workType",
      ]);
      assert.equal(JSON.stringify(body).includes("Jon"), false);
      assert.equal(JSON.stringify(body).includes("Ormond"), false);

      const badSince = await fetch(`${server.url}/api/ops/marketing-library?since=not-a-date`, {
        headers: { authorization: "Bearer key-a" },
      });
      assert.equal(badSince.status, 400);

      const patch = await fetch(`${server.url}/api/marketing-library/a2`, {
        method: "PATCH",
        headers: { authorization: "Bearer key-a", "content-type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      });
      assert.equal(patch.status, 401);
    } finally {
      await server.close();
    }
  });

  it("parses since as an ISO timestamp", () => {
    assert.equal(parseSince(undefined).ok, true);
    assert.equal(parseSince("nope").ok, false);
  });
});
