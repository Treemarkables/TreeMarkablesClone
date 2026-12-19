/**
 * Run: node --experimental-strip-types --test client/src/lib/metaPixel.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { nextMetaPixelPath } from "./metaPixel.ts";

describe("nextMetaPixelPath", () => {
  it("skips the first mount so the base snippet PageView is not doubled", () => {
    assert.deepEqual(nextMetaPixelPath(null, "/"), {
      path: "/",
      firePageView: false,
    });
  });

  it("fires PageView on later marketing route changes", () => {
    assert.deepEqual(nextMetaPixelPath("/", "/tree-removal"), {
      path: "/tree-removal",
      firePageView: true,
    });
    assert.deepEqual(nextMetaPixelPath("/tree-removal", "/contact"), {
      path: "/contact",
      firePageView: true,
    });
  });

  it("does not fire again for the same path or for staff app routes", () => {
    assert.deepEqual(nextMetaPixelPath("/contact", "/contact"), {
      path: "/contact",
      firePageView: false,
    });
    assert.deepEqual(nextMetaPixelPath("/", "/dispatch"), {
      path: "/dispatch",
      firePageView: false,
    });
  });
});
