import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  acceptEditedCaption,
  applyPhotoRole,
  buildCaptionPrompt,
  captionIsPrivateSafe,
  marketingWorkType,
  resolveCaption,
  suburbFromAddress,
  templateCaption,
} from "./marketingCaption.ts";

const block = {
  customerName: "Jon Smythh",
  phones: ["021 555 0188"],
  emails: ["jon@example.com"],
  streetAddress: "42 Ormond Road, Mangapapa, Gisborne 4010",
};

describe("marketing captions stay off the customer's details", () => {
  it("keeps the suburb and drops the street", () => {
    assert.equal(suburbFromAddress("42 Ormond Road, Mangapapa, Gisborne 4010"), "Mangapapa");
    assert.equal(suburbFromAddress("12 Stret Rd, Gisborne"), "Gisborne");
    assert.equal(suburbFromAddress("Address not specified"), "");
    assert.equal(suburbFromAddress("Mangapapa, Gisborne"), "Mangapapa");
  });

  it("builds a template from the work type and suburb", () => {
    assert.equal(templateCaption("Tree removal", "Mangapapa"), "Tree removal in Mangapapa");
    assert.equal(marketingWorkType({
      title: "Tree removal for Jon Smythh",
      description: "Call 021 555 0188 about 42 Ormond Road",
    }, block), "Tree removal for");
  });

  it("rejects a caption that repeats a name, phone, or street", () => {
    assert.equal(captionIsPrivateSafe("Tree removal in Mangapapa", block), true);
    assert.equal(captionIsPrivateSafe("Nice work Jon Smythh", block), false);
    assert.equal(captionIsPrivateSafe("Call 021 555 0188", block), false);
    assert.equal(captionIsPrivateSafe("42 Ormond Road done", block), false);
    assert.equal(acceptEditedCaption("Jon Smythh's trees", block).ok, false);
  });

  it("asks the model only for the work and the suburb", async () => {
    let prompt = "";
    const resolved = await resolveCaption({
      job: {
        title: "Hedge reduction",
        description: "Jon Smythh at 42 Ormond Road wants the front hedge lowered. Phone 021 555 0188. jon@example.com",
      },
      address: "42 Ormond Road, Mangapapa, Gisborne 4010",
      block,
      complete: async (value) => {
        prompt = value;
        return JSON.stringify({ caption: "Hedge reduction in Mangapapa" });
      },
    });
    assert.equal(resolved.source, "ai");
    assert.equal(resolved.caption, "Hedge reduction in Mangapapa");
    assert.equal(prompt.includes("Jon Smythh"), false);
    assert.equal(prompt.includes("021"), false);
    assert.equal(prompt.includes("Ormond"), false);
    assert.equal(prompt.includes("jon@example.com"), false);
    assert.equal(prompt.includes("Mangapapa"), true);
  });

  it("falls back to the template when the model names the customer", async () => {
    const resolved = await resolveCaption({
      job: { title: "Stump grinding", description: "Grind the stump" },
      address: "12 Stret Rd, Gisborne",
      block,
      complete: async () => JSON.stringify({ caption: "Stump grinding for Jon Smythh" }),
    });
    assert.equal(resolved.source, "template");
    assert.equal(resolved.caption, "Stump grinding in Gisborne");
  });

  it("uses the template when no AI provider is configured", async () => {
    const resolved = await resolveCaption({
      job: { title: "Tree removal" },
      address: "Mangapapa, Gisborne",
      block,
    });
    assert.deepEqual(
      { caption: resolved.caption, source: resolved.source },
      { caption: "Tree removal in Mangapapa", source: "template" },
    );
    assert.equal(buildCaptionPrompt("Tree removal", "Mangapapa", "").includes("person's name"), true);
  });

  it("moves a photo between Before and After and treats the latest tag as the pair", () => {
    const first = applyPhotoRole([], [], "/objects/photos/a.jpg", "before");
    const second = applyPhotoRole(first.beforePhotos, first.afterPhotos, "/objects/photos/b.jpg", "after");
    const swapped = applyPhotoRole(second.beforePhotos, second.afterPhotos, "/objects/photos/a.jpg", "after");
    assert.deepEqual(second, {
      beforePhotos: ["/objects/photos/a.jpg"],
      afterPhotos: ["/objects/photos/b.jpg"],
    });
    assert.deepEqual(swapped.beforePhotos, []);
    assert.deepEqual(swapped.afterPhotos, ["/objects/photos/b.jpg", "/objects/photos/a.jpg"]);
  });
});
