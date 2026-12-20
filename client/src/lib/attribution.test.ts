/**
 * Run: npx tsx --test client/src/lib/attribution.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  captureAttributionFromLocation,
  hasCampaignParams,
} from "./attribution.ts";
import { mapAttributionToLeadSource } from "../../../shared/leadSource.ts";

describe("hasCampaignParams", () => {
  it("detects UTM and click-ID params", () => {
    assert.equal(hasCampaignParams("?utm_source=google&utm_medium=cpc"), true);
    assert.equal(hasCampaignParams("?gclid=abc"), true);
    assert.equal(hasCampaignParams("?fbclid=xyz"), true);
    assert.equal(hasCampaignParams("?page=2"), false);
    assert.equal(hasCampaignParams(""), false);
  });
});

describe("captureAttributionFromLocation", () => {
  it("reads campaign params, landing URL, and referrer", () => {
    const captured = captureAttributionFromLocation({
      href: "https://www.treemarkables.co.nz/tree-removal?utm_source=google&utm_medium=cpc&gclid=CLICK",
      pathname: "/tree-removal",
      search: "?utm_source=google&utm_medium=cpc&gclid=CLICK",
      referrer: "https://www.google.com/",
    });
    assert.equal(captured.utmSource, "google");
    assert.equal(captured.utmMedium, "cpc");
    assert.equal(captured.gclid, "CLICK");
    assert.equal(
      captured.landingPageUrl,
      "https://www.treemarkables.co.nz/tree-removal?utm_source=google&utm_medium=cpc&gclid=CLICK",
    );
    assert.equal(captured.referrer, "https://www.google.com/");
    assert.equal(mapAttributionToLeadSource(captured), "google_ads");
  });

  it("clips oversized click IDs and landing URLs", () => {
    const captured = captureAttributionFromLocation({
      href: "https://example.com/" + "a".repeat(3000),
      pathname: "/",
      search: `?fbclid=${"f".repeat(400)}`,
      referrer: "",
    });
    assert.equal(captured.fbclid?.length, 255);
    assert.equal(captured.landingPageUrl?.length, 2048);
    assert.equal(captured.referrer, undefined);
  });
});

describe("session last-paid-touch (pure merge via capture)", () => {
  it("keeps a later organic navigation from looking like a new campaign", () => {
    assert.equal(hasCampaignParams("?utm_source=facebook"), true);
    const later = captureAttributionFromLocation({
      href: "https://www.treemarkables.co.nz/contact",
      pathname: "/contact",
      search: "",
      referrer: "https://www.treemarkables.co.nz/tree-removal",
    });
    assert.equal(later.utmSource, undefined);
    assert.equal(later.fbclid, undefined);
  });
});
