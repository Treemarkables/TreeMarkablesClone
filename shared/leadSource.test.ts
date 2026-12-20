/**
 * Run: node --experimental-strip-types --test shared/leadSource.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  attributionFromLeadSourceJson,
  clipJobAttribution,
  leadSourceLabel,
  leadSourceSelectOptions,
  mapAttributionToLeadSource,
  mapHearAboutToLeadSource,
  normalizeLeadSource,
} from "./leadSource.ts";

describe("normalizeLeadSource", () => {
  it("maps legacy keys onto the 8 standard buckets", () => {
    assert.equal(normalizeLeadSource("ppc"), "google_ads");
    assert.equal(normalizeLeadSource("google"), "google_organic");
    assert.equal(normalizeLeadSource("seo"), "google_organic");
    assert.equal(normalizeLeadSource("google_maps"), "google_business_profile");
    assert.equal(normalizeLeadSource("instagram"), "facebook");
    assert.equal(normalizeLeadSource("friend"), "referral");
    assert.equal(normalizeLeadSource("word_of_mouth"), "referral");
    assert.equal(normalizeLeadSource("direct"), "website");
    assert.equal(normalizeLeadSource("quote_request"), "website");
    assert.equal(normalizeLeadSource("phone"), "other");
    assert.equal(normalizeLeadSource("sms"), "other");
    assert.equal(normalizeLeadSource("saw_working"), "other");
    assert.equal(normalizeLeadSource("advertisement"), "other");
  });

  it("keeps council as a legacy stored value", () => {
    assert.equal(normalizeLeadSource("council"), "council");
    assert.equal(leadSourceLabel("council"), "Council");
  });

  it("leaves the 8 standard keys unchanged", () => {
    assert.equal(normalizeLeadSource("google_ads"), "google_ads");
    assert.equal(normalizeLeadSource("website"), "website");
  });
});

describe("leadSourceSelectOptions", () => {
  it("lists the 8 standard options and does not include council", () => {
    const values = leadSourceSelectOptions().map((option) => option.value);
    assert.deepEqual(values, [
      "google_ads",
      "google_organic",
      "google_business_profile",
      "facebook",
      "repeat",
      "referral",
      "website",
      "other",
    ]);
    assert.equal(values.includes("council"), false);
  });

  it("prepends a stored legacy value so existing cards still render", () => {
    const options = leadSourceSelectOptions("google_maps");
    assert.equal(options[0]?.value, "google_maps");
    assert.equal(options[0]?.label, "Google Business Profile");
  });
});

describe("mapAttributionToLeadSource", () => {
  it("maps gclid and google paid UTMs to google_ads", () => {
    assert.equal(mapAttributionToLeadSource({ gclid: "abc" }), "google_ads");
    assert.equal(
      mapAttributionToLeadSource({ utmSource: "google", utmMedium: "cpc" }),
      "google_ads",
    );
    assert.equal(
      mapAttributionToLeadSource({ utmSource: "Google", utmMedium: "ppc" }),
      "google_ads",
    );
  });

  it("maps Google Business Profile tags", () => {
    assert.equal(
      mapAttributionToLeadSource({ utmSource: "gbp" }),
      "google_business_profile",
    );
    assert.equal(
      mapAttributionToLeadSource({ utmMedium: "maps" }),
      "google_business_profile",
    );
  });

  it("maps fbclid and Meta UTMs to facebook", () => {
    assert.equal(mapAttributionToLeadSource({ fbclid: "fb.1" }), "facebook");
    assert.equal(mapAttributionToLeadSource({ utmSource: "instagram" }), "facebook");
    assert.equal(mapAttributionToLeadSource({ utmSource: "meta" }), "facebook");
  });

  it("maps any other utm_source to other", () => {
    assert.equal(mapAttributionToLeadSource({ utmSource: "newsletter" }), "other");
  });

  it("uses referrer when there are no tags", () => {
    assert.equal(
      mapAttributionToLeadSource({ referrer: "https://www.google.co.nz/search?q=trees" }),
      "google_organic",
    );
    assert.equal(
      mapAttributionToLeadSource({ referrer: "https://l.facebook.com/" }),
      "facebook",
    );
    assert.equal(
      mapAttributionToLeadSource({ referrer: "https://www.instagram.com/" }),
      "facebook",
    );
  });

  it("uses hearAbout only when no tracking signal exists", () => {
    assert.equal(
      mapAttributionToLeadSource({}, "Word of mouth/Referral"),
      "referral",
    );
    assert.equal(
      mapAttributionToLeadSource({ gclid: "abc" }, "Word of mouth/Referral"),
      "google_ads",
    );
    assert.equal(
      mapAttributionToLeadSource(
        { referrer: "https://www.google.co.nz/" },
        "Facebook",
      ),
      "google_organic",
    );
  });

  it("defaults to website when there are no tags and no external referrer", () => {
    assert.equal(mapAttributionToLeadSource({}), "website");
    assert.equal(
      mapAttributionToLeadSource({
        referrer: "https://www.treemarkables.co.nz/tree-removal",
        pageUrl: "https://www.treemarkables.co.nz/contact",
      }),
      "website",
    );
  });
});

describe("mapHearAboutToLeadSource", () => {
  it("maps the public form answers", () => {
    assert.equal(mapHearAboutToLeadSource("Google"), "google_organic");
    assert.equal(mapHearAboutToLeadSource("Previous customer"), "repeat");
    assert.equal(mapHearAboutToLeadSource("Local advertising"), "other");
  });
});

describe("clipJobAttribution", () => {
  it("trims and length-limits stored fields", () => {
    const clipped = clipJobAttribution({
      utmSource: "  google  ",
      gclid: "x".repeat(300),
      landingPageUrl: "https://example.com/" + "a".repeat(3000),
      sourceConversationId: "conv-1",
    });
    assert.equal(clipped.utmSource, "google");
    assert.equal(clipped.gclid?.length, 255);
    assert.equal(clipped.landingPageUrl?.length, 2048);
    assert.equal(clipped.sourceConversationId, "conv-1");
  });
});

describe("attributionFromLeadSourceJson", () => {
  it("copies click IDs and prefers landingPageUrl, then pageUrl", () => {
    const fields = attributionFromLeadSourceJson({
      gclid: "g1",
      fbclid: "f1",
      utmCampaign: "spring",
      pageUrl: "https://www.treemarkables.co.nz/?gclid=g1",
    });
    assert.equal(fields.gclid, "g1");
    assert.equal(fields.fbclid, "f1");
    assert.equal(fields.utmCampaign, "spring");
    assert.equal(fields.landingPageUrl, "https://www.treemarkables.co.nz/?gclid=g1");
  });
});
