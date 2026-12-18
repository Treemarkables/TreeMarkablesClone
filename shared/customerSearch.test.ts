/**
 * Run: node --experimental-strip-types --test shared/customerSearch.test.ts
 *
 * Covers the New Work Order customer search: a full name or a local mobile
 * must still find the existing customer record.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SEARCH_FOLD_FROM,
  SEARCH_FOLD_TO,
  customerMatchesSearch,
  customerPickerUrl,
  customerSearchPlan,
  customerSearchRank,
  likeContainsPattern,
} from "./customerSearch.ts";

const existingMark = {
  name: "Mark",
  phone: "+64273326684",
  mobile: null,
  email: null,
  address: "185 Papatū Road",
};

const fullNameMark = {
  name: "Mark Karalus",
  phone: "0273326684",
  mobile: "0273326684",
  email: "mark.karalus@gmail.com",
  address: "185 Papatu Road Manutuke",
};

describe("New Work Order customer search", () => {
  it("finds a customer stored under their first name when the search is the full name", () => {
    assert.equal(customerMatchesSearch(existingMark, "Mark Karalus"), true);
    assert.ok(
      customerSearchRank(fullNameMark, "Mark Karalus") >
        customerSearchRank(existingMark, "Mark Karalus"),
    );
  });

  it("finds the +64 mobile when the search is the local 027 number", () => {
    assert.equal(customerMatchesSearch(existingMark, "0273326684"), true);
    assert.equal(customerMatchesSearch(existingMark, "027 332 6684"), true);
    assert.equal(customerSearchPlan("0273326684").phoneKey, "73326684");
    assert.equal(customerSearchPlan("+64273326684").phoneKey, "73326684");
  });

  it("finds an address that differs only by a macron", () => {
    assert.equal(customerMatchesSearch(existingMark, "Papatu"), true);
    assert.equal(customerMatchesSearch(existingMark, "papatū road"), true);
  });

  it("finds a customer by email", () => {
    assert.equal(customerMatchesSearch(fullNameMark, "karalus@gmail"), true);
  });

  it("does not treat an unrelated customer as a match", () => {
    const council = {
      name: "Gisborne District Council",
      email: "samantha.fraser@gdc.govt.nz",
      phone: "021805545",
      address: "PO Box 747, Gisborne 4040",
    };
    assert.equal(customerMatchesSearch(council, "Mark Karalus"), false);
    assert.equal(customerMatchesSearch(council, "0273326684"), false);
    assert.equal(customerSearchRank(council, "Mark Karalus"), 0);
  });

  it("asks the server to search once two characters are typed, and lists active customers before that", () => {
    assert.equal(
      customerPickerUrl(""),
      "/api/customers?limit=50&offset=0&filter=active&sort=name",
    );
    assert.equal(
      customerPickerUrl("  M"),
      "/api/customers?limit=50&offset=0&filter=active&sort=name",
    );
    assert.equal(
      customerPickerUrl("Mark Karalus"),
      "/api/customers?search=Mark%20Karalus",
    );
  });

  it("escapes LIKE wildcards and keeps the accent fold maps the same length", () => {
    assert.equal(likeContainsPattern("100%_"), "%100\\%\\_%");
    assert.equal(SEARCH_FOLD_FROM.length, SEARCH_FOLD_TO.length);
    assert.deepEqual(customerSearchPlan("Mark Karalus").tokens, ["mark", "karalus"]);
  });
});
