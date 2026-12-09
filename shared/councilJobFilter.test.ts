/**
 * Run: node --experimental-strip-types --test shared/councilJobFilter.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isGisborneDistrictCouncilJob } from "./councilJobFilter.ts";

describe("isGisborneDistrictCouncilJob", () => {
  it("matches the council name, ignoring case and extra spaces", () => {
    assert.equal(isGisborneDistrictCouncilJob({ customerName: "Gisborne District Council" }), true);
    assert.equal(isGisborneDistrictCouncilJob({ customerName: "  gisborne   district council " }), true);
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "Sam Fraser",
        billingNameOverride: "Gisborne District Council",
      }),
      true,
    );
  });

  it("matches older jobs by a GDC contact email", () => {
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "Sam Fraser",
        emails: ["sam.fraser@gdc.govt.nz"],
      }),
      true,
    );
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "Daniel Thompson",
        emails: ["Daniel.Thompson@GDC.govt.nz"],
      }),
      true,
    );
  });

  it("does not match Kiwa Pools or Recovery Emergency Management", () => {
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "Kiwa Pools",
        emails: ["Campbell.Macgregor@gdc.govt.nz"],
        billingNameOverride: "Gisborne District Council",
      }),
      false,
    );
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "kiwa pools",
        emails: ["pools@gdc.govt.nz"],
      }),
      false,
    );
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "Recovery Emergency Management",
        emails: ["dannielle.koia@gdc.govt.nz"],
      }),
      false,
    );
    assert.equal(
      isGisborneDistrictCouncilJob({
        customerName: "Recovery emergency management",
        emails: ["rem@gdc.govt.nz"],
      }),
      false,
    );
  });

  it("leaves other customers alone", () => {
    assert.equal(isGisborneDistrictCouncilJob({ customerName: "Jane Smith", emails: ["jane@gmail.com"] }), false);
    assert.equal(isGisborneDistrictCouncilJob({ customerName: "Gisborne Council" }), false);
    assert.equal(isGisborneDistrictCouncilJob({ customerName: "GDC" }), false);
    assert.equal(
      isGisborneDistrictCouncilJob({ customerName: "Harbourview Property Management", emails: ["office@example.com"] }),
      false,
    );
  });
});
