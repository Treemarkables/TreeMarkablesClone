/**
 * Run: node --experimental-strip-types --test shared/marketingAnalytics.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_META_PIXEL_ID,
  resolveMetaPixelId,
  treemarkablesMetaPixelSnippet,
} from "./marketingAnalytics.ts";

describe("Meta Pixel marketing snippet", () => {
  it("defaults to the Treemarkables Replit pixel and rejects junk overrides", () => {
    assert.equal(DEFAULT_META_PIXEL_ID, "1528237838194425");
    assert.equal(resolveMetaPixelId(undefined), DEFAULT_META_PIXEL_ID);
    assert.equal(resolveMetaPixelId(""), DEFAULT_META_PIXEL_ID);
    assert.equal(resolveMetaPixelId("not-a-pixel"), DEFAULT_META_PIXEL_ID);
    assert.equal(resolveMetaPixelId(" 999888777666 "), "999888777666");
  });

  it("emits the standard base code, init, PageView, and noscript fallback", () => {
    const snippet = treemarkablesMetaPixelSnippet();
    assert.match(snippet, /https:\/\/connect\.facebook\.net\/en_US\/fbevents\.js/);
    assert.match(snippet, /fbq\('init', '1528237838194425'\)/);
    assert.match(snippet, /fbq\('track', 'PageView'\)/);
    assert.match(snippet, /facebook\.com\/tr\?id=1528237838194425&ev=PageView&noscript=1/);
    assert.doesNotMatch(snippet, /<script[^>]+src=/);
  });
});
