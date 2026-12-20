/**
 * Run: node --experimental-strip-types --test server/leadSourceAttribution.test.ts
 *
 * Persistence helpers used by POST /api/contact, POST /api/jobs, and
 * POST /api/leads. These tests do not open a database connection.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  attributionFromLeadSourceJson,
  clipJobAttribution,
  jobAttributionFromConversation,
  mapAttributionToLeadSource,
} from "../shared/leadSource.ts";

// Mirrors the additive fields on shared/schema.ts leadSourceSchema.
const attributionPayloadSchema = z.object({
  pageUrl: z.string().max(2048).optional(),
  firstTouchPageUrl: z.string().max(2048).optional(),
  fbclid: z.string().max(255).optional(),
  landingPageUrl: z.string().max(2048).optional(),
  gclid: z.string().max(255).optional(),
});

describe("leadSourceSchema attribution validation", () => {
  it("keeps the shared schema aligned with the length limits", () => {
    const schemaSource = readFileSync(new URL("../shared/schema.ts", import.meta.url), "utf8");
    assert.match(schemaSource, /fbclid: z\.string\(\)\.max\(255\)\.optional\(\)/);
    assert.match(schemaSource, /landingPageUrl: z\.string\(\)\.max\(2048\)\.optional\(\)/);
    assert.match(schemaSource, /pageUrl: z\.string\(\)\.max\(2048\)\.optional\(\)/);
    assert.match(schemaSource, /firstTouchPageUrl: z\.string\(\)\.max\(2048\)\.optional\(\)/);
    assert.match(schemaSource, /utmSource: text\("utm_source"\)/);
    assert.match(schemaSource, /sourceConversationId: varchar\("source_conversation_id"\)/);
    assert.match(schemaSource, /attribution: jsonb\("attribution"\)/);
  });

  it("accepts fbclid and long landing URLs", () => {
    const parsed = attributionPayloadSchema.safeParse({
      pageUrl: "https://www.treemarkables.co.nz/tree-removal?" + "utm_campaign=" + "x".repeat(600),
      firstTouchPageUrl: "https://www.treemarkables.co.nz/" + "a".repeat(600),
      fbclid: "IwAR123",
      landingPageUrl: "https://www.treemarkables.co.nz/hedge-trimming?fbclid=IwAR123",
      gclid: "Cj0KCQ",
    });
    assert.equal(parsed.success, true);
  });

  it("rejects oversized click IDs so they are never stored raw", () => {
    const parsed = attributionPayloadSchema.safeParse({
      fbclid: "f".repeat(256),
    });
    assert.equal(parsed.success, false);
  });
});

describe("conversation to job attribution carry-through", () => {
  it("maps stored conversation attribution onto job columns", () => {
    const conversation = {
      id: "conv-99",
      leadSource: "google_ads",
      attribution: {
        utmSource: "google",
        utmMedium: "cpc",
        utmCampaign: "spring-removal",
        gclid: "CLICK123",
        landingPageUrl: "https://www.treemarkables.co.nz/tree-removal?gclid=CLICK123",
      },
    };
    const carried = jobAttributionFromConversation(conversation);
    assert.equal(carried.leadSource, "google_ads");
    assert.equal(carried.sourceConversationId, "conv-99");
    assert.equal(carried.gclid, "CLICK123");
    assert.equal(carried.utmCampaign, "spring-removal");
    assert.equal(
      mapAttributionToLeadSource(conversation.attribution),
      "google_ads",
    );
  });

  it("does not invent website when conversation attribution exists", () => {
    const mapped = mapAttributionToLeadSource({
      fbclid: "fb.1",
      utmSource: "facebook",
    });
    assert.equal(mapped, "facebook");
    assert.notEqual(mapped, "website");
  });
});

describe("job attribution clipping", () => {
  it("length-limits fields posted to /api/jobs", () => {
    const clipped = clipJobAttribution({
      utmSource: "google",
      utmMedium: "cpc",
      gclid: "g".repeat(400),
      fbclid: "f".repeat(400),
      landingPageUrl: "https://example.com/" + "p".repeat(3000),
      sourceConversationId: "c".repeat(400),
    });
    assert.equal(clipped.gclid?.length, 255);
    assert.equal(clipped.fbclid?.length, 255);
    assert.equal(clipped.landingPageUrl?.length, 2048);
    assert.equal(clipped.sourceConversationId?.length, 255);
  });

  it("reads landing page from pageUrl when landingPageUrl is absent", () => {
    const fields = attributionFromLeadSourceJson({
      pageUrl: "https://www.treemarkables.co.nz/?utm_source=google",
      utmSource: "google",
    });
    assert.equal(fields.landingPageUrl, "https://www.treemarkables.co.nz/?utm_source=google");
  });
});
