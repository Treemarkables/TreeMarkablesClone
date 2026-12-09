/**
 * Run: node --experimental-strip-types --test shared/customerSiteAddresses.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addressKey,
  collectCustomerSiteAddresses,
  composeCustomerAddress,
  defaultSiteAddress,
  isMeaningfulAddress,
} from "./customerSiteAddresses.ts";

describe("collectCustomerSiteAddresses", () => {
  it("treats the placeholder and blank values as no address", () => {
    assert.equal(isMeaningfulAddress("Address not specified"), false);
    assert.equal(isMeaningfulAddress("  address not specified  "), false);
    assert.equal(isMeaningfulAddress(""), false);
    assert.equal(isMeaningfulAddress("  12 Stanley Road  "), true);
  });

  it("keeps one row when the customer record and a job share an address", () => {
    const options = collectCustomerSiteAddresses({
      primaryAddress: "12 Stanley Road, Gisborne",
      jobs: [
        {
          address: "12 Stanley Road, Gisborne",
          jobNumber: "4100",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        {
          address: "4 Beach Road, Wainui",
          jobNumber: "4202",
          createdAt: "2026-06-01T00:00:00.000Z",
        },
      ],
    });
    assert.equal(options.length, 2);
    assert.equal(options[0]?.label, "Primary");
    assert.equal(options[0]?.address, "12 Stanley Road, Gisborne");
    assert.match(options[0]?.detail ?? "", /4100/);
    assert.equal(options[1]?.label, "Most recent");
    assert.equal(options[1]?.address, "4 Beach Road, Wainui");
    assert.equal(defaultSiteAddress(options), "12 Stanley Road, Gisborne");
  });

  it("defaults to the most recent job site when the customer record has no address", () => {
    const options = collectCustomerSiteAddresses({
      primaryAddress: "Address not specified",
      jobs: [
        {
          address: "1 Old Road",
          jobNumber: "100",
          createdAt: "2024-01-01T00:00:00.000Z",
        },
        {
          address: "9 New Road",
          jobNumber: "200",
          updatedAt: "2026-08-01T00:00:00.000Z",
          createdAt: "2025-01-01T00:00:00.000Z",
        },
      ],
    });
    assert.equal(options.length, 2);
    assert.equal(options[0]?.label, "Most recent");
    assert.equal(options[0]?.address, "9 New Road");
    assert.equal(defaultSiteAddress(options), "9 New Road");
    assert.equal(options[1]?.label, "Job 100");
  });

  it("collapses punctuation and keeps the newer job number", () => {
    const options = collectCustomerSiteAddresses({
      jobs: [
        {
          address: "12 Main St.",
          jobNumber: "1",
          createdAt: "2024-01-01T00:00:00.000Z",
        },
        {
          address: "12 main st",
          jobNumber: "2",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    assert.equal(options.length, 1);
    assert.equal(addressKey("12 Main St."), addressKey("12 main st"));
    assert.equal(options[0]?.address, "12 main st");
    assert.equal(options[0]?.detail, "Job 2");
  });

  it("includes a contact address that is not already a job site", () => {
    const options = collectCustomerSiteAddresses({
      primaryAddress: "10 Home Street",
      contacts: [{ firstName: "Ana", lastName: "Lee", address: "88 Rental Lane" }],
    });
    assert.equal(options.length, 2);
    assert.equal(options[1]?.label, "Ana Lee");
    assert.equal(options[1]?.source, "contact");
    assert.equal(options[1]?.address, "88 Rental Lane");
  });

  it("returns a single option when the client has one address", () => {
    const options = collectCustomerSiteAddresses({
      primaryAddress: "5 Only Street",
      jobs: [{ address: "Address not specified", jobNumber: "9" }],
    });
    assert.equal(options.length, 1);
    assert.equal(options[0]?.source, "primary");
  });
});

describe("composeCustomerAddress", () => {
  it("uses city and region when the street is empty", () => {
    assert.equal(
      composeCustomerAddress({ address: null, city: "Gisborne", region: "Gisborne" }),
      "Gisborne, Gisborne",
    );
  });

  it("uses a name that looks like a street address", () => {
    assert.equal(composeCustomerAddress({ name: "175 gaddums" }), "175 gaddums");
    assert.equal(composeCustomerAddress({ name: "Jules Hal" }), "");
  });
});
