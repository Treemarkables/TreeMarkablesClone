/**
 * Run: node --experimental-strip-types --test shared/quoteSendLeadSource.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  LEAD_SOURCE_REQUIRED_MESSAGE,
  hasFilledLeadSource,
  quoteSendLeadSourceBlock,
  quoteSendRequiresLeadSource,
  storedLeadSourceOf,
} from "./quoteSendLeadSource.ts";

describe("hasFilledLeadSource", () => {
  it("treats blank, null, and whitespace as empty", () => {
    assert.equal(hasFilledLeadSource(null), false);
    assert.equal(hasFilledLeadSource(undefined), false);
    assert.equal(hasFilledLeadSource(""), false);
    assert.equal(hasFilledLeadSource("   "), false);
  });

  it("accepts standard and legacy non-empty values", () => {
    assert.equal(hasFilledLeadSource("google_ads"), true);
    assert.equal(hasFilledLeadSource("ppc"), true);
    assert.equal(hasFilledLeadSource("google_maps"), true);
  });
});

describe("quoteSendRequiresLeadSource", () => {
  it("blocks a non-GDC job with a blank lead_source", () => {
    assert.equal(
      quoteSendRequiresLeadSource({
        job: { leadSource: null, customerName: "Jane Smith" },
        customer: { name: "Jane Smith", email: "jane@example.com" },
      }),
      true,
    );
    assert.equal(
      quoteSendLeadSourceBlock({
        job: { leadSource: "", customerName: "Jane Smith" },
        customer: { name: "Jane Smith" },
      }),
      LEAD_SOURCE_REQUIRED_MESSAGE,
    );
  });

  it("allows a valid standard lead_source", () => {
    assert.equal(
      quoteSendRequiresLeadSource({
        job: { leadSource: "google_ads", customerName: "Jane Smith" },
        customer: { name: "Jane Smith" },
      }),
      false,
    );
    assert.equal(
      quoteSendLeadSourceBlock({
        job: { leadSource: "referral", customerName: "Jane Smith" },
      }),
      null,
    );
  });

  it("allows a legacy non-empty lead_source on older jobs", () => {
    assert.equal(
      quoteSendRequiresLeadSource({
        job: { leadSource: "ppc", customerName: "Jane Smith" },
      }),
      false,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: { leadSource: "word_of_mouth", customerName: "Jane Smith" },
      }),
      false,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: { leadSource: "google_maps", customerName: "Jane Smith" },
      }),
      false,
    );
  });

  it("allows Gisborne District Council even with a blank lead_source", () => {
    assert.equal(
      quoteSendRequiresLeadSource({
        job: { leadSource: null, customerName: "Gisborne District Council" },
        customer: { name: "Gisborne District Council" },
      }),
      false,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: {
          leadSource: "",
          customerName: "Sam Fraser",
          jobContactEmail: "sam.fraser@gdc.govt.nz",
        },
        customer: { name: "Sam Fraser", email: "sam.fraser@gdc.govt.nz" },
      }),
      false,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: {
          leadSource: null,
          customerName: "Aaron Whiteman",
          billingNameOverride: "Gisborne District Council",
        },
        customer: { name: "Aaron Whiteman" },
      }),
      false,
    );
  });

  it("still requires lead_source for Kiwa Pools and Recovery Emergency Management", () => {
    assert.equal(
      quoteSendRequiresLeadSource({
        job: {
          leadSource: null,
          customerName: "Kiwa Pools",
          jobContactEmail: "pools@gdc.govt.nz",
        },
        customer: { name: "Kiwa Pools", email: "pools@gdc.govt.nz" },
      }),
      true,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: {
          leadSource: null,
          customerName: "Recovery Emergency Management",
          jobContactEmail: "rem@gdc.govt.nz",
        },
        customer: { name: "Recovery Emergency Management" },
      }),
      true,
    );
  });

  it("uses storedLeadSource when GET painted a display-only repeat", () => {
    assert.equal(
      storedLeadSourceOf({ leadSource: "repeat", storedLeadSource: null }),
      null,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: {
          leadSource: "repeat",
          storedLeadSource: null,
          customerName: "Jane Smith",
        },
      }),
      true,
    );
    assert.equal(
      quoteSendRequiresLeadSource({
        job: {
          leadSource: "repeat",
          storedLeadSource: "repeat",
          customerName: "Jane Smith",
        },
      }),
      false,
    );
  });

  it("does not require lead_source when there is no job card", () => {
    assert.equal(quoteSendRequiresLeadSource({ job: null }), false);
  });
});
