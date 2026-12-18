import { describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { composeMarketingLayouts, longSide } from "./marketingComposite.ts";

describe("marketing before/after composite", () => {
  it("builds a side-by-side and a stacked master, each at least 2160px on the long side", async () => {
    const before = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 90, b: 40 } },
    }).jpeg().toBuffer();
    const after = await sharp({
      create: { width: 640, height: 480, channels: 3, background: { r: 180, g: 150, b: 70 } },
    }).jpeg().toBuffer();
    const logo = await sharp({
      create: { width: 80, height: 80, channels: 4, background: { r: 57, g: 255, b: 20, alpha: 1 } },
    }).png().toBuffer();

    const composed = await composeMarketingLayouts(before, after, {
      caption: "Hedge reduction in Mangapapa & Gisborne",
      brand: {
        companyName: "Treemarkables",
        tagline: "Treemarkables · Gisborne tree care",
        accentColor: "#39FF14",
        headerColor: "#0b0b0b",
        logo,
      },
    });

    assert.equal(composed.sideBySide[0], 0xff);
    assert.equal(composed.sideBySide[1], 0xd8);
    assert.equal(composed.stacked[0], 0xff);
    assert.ok(longSide(composed.sideBySideSize) >= 2160);
    assert.ok(longSide(composed.stackedSize) >= 2160);
    assert.ok(composed.sideBySideSize.width > composed.sideBySideSize.height);
    assert.ok(composed.stackedSize.height > composed.stackedSize.width);
    const sideMeta = await sharp(composed.sideBySide).metadata();
    const stackMeta = await sharp(composed.stacked).metadata();
    assert.equal(sideMeta.width, composed.sideBySideSize.width);
    assert.equal(stackMeta.height, composed.stackedSize.height);
  });
});
