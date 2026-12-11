/**
 * Run: npx tsx --test client/src/lib/screenshotImage.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  HEIC_SCREENSHOT_MESSAGE,
  SCREENSHOT_MAX_EDGE,
  fitWithin,
  isHeicFile,
  screenshotErrorDescription,
} from "./screenshotImage.ts";

describe("screenshot upload prep", () => {
  it("fits a 1170×2532 iPhone screenshot inside 1600px", () => {
    const size = fitWithin(1170, 2532, SCREENSHOT_MAX_EDGE);
    assert.equal(size.height, 1600);
    assert.equal(size.width, 739);
    assert.ok(Math.max(size.width, size.height) <= 1600);
  });

  it("leaves a small image at its own size", () => {
    assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
  });

  it("recognises HEIC and HEIF from the type or the file name", () => {
    assert.equal(isHeicFile({ type: "image/heic", name: "IMG_0001.HEIC" }), true);
    assert.equal(isHeicFile({ type: "", name: "photo.heif" }), true);
    assert.equal(isHeicFile({ type: "image/png", name: "screenshot.png" }), false);
    assert.match(HEIC_SCREENSHOT_MESSAGE, /HEIC/);
  });
});

describe("screenshot error text", () => {
  it("shows a specific server message", () => {
    const message = "Screenshot reading is unavailable because the AI model was rejected: The model `gpt-5` does not exist";
    assert.equal(screenshotErrorDescription(new Error(message)), message);
  });

  it("replaces a dropped connection and an HTML gateway page", () => {
    assert.match(screenshotErrorDescription(new Error("Failed to fetch")), /could not reach the server/i);
    assert.match(screenshotErrorDescription(new Error("")), /could not reach the server/i);
    const html = "504: <!DOCTYPE html><html><body>" + "x".repeat(200) + "</body></html>";
    assert.match(screenshotErrorDescription(new Error(html)), /timed out|error page/i);
  });
});
