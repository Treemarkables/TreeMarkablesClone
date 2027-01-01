import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(".");

function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

describe("tree removal internal links on pages outside open marketing PRs", () => {
  it("points the blog index at /tree-removal with a descriptive anchor", () => {
    const blog = read("client/src/pages/Blog.tsx");
    assert.match(blog, /href="\/tree-removal"/);
    assert.match(blog, /removing a dangerous tree/);
    assert.match(blog, /href="\/tree-pruning"/);
    assert.match(blog, /crown thinning and deadwooding/);
    assert.equal((blog.match(/href="\/tree-removal"/g) || []).length, 1);
  });

  it("adds removal-related reading on the East Coast and Wairoa pages", () => {
    const coast = read("client/src/pages/EastCoast.tsx");
    const wairoa = read("client/src/pages/Wairoa.tsx");
    assert.match(coast, /EAST_COAST_PAGE\.services/);
    assert.match(coast, /\/blog\/hazardous-tree-removal-gisborne-5-signs-dangerous-tree/);
    assert.match(coast, /signs a coast tree is unsafe to leave/);
    assert.match(coast, /\/blog\/flying-fox-branch-lowering-gisborne/);
    assert.match(wairoa, /WAIROA_PAGE\.services/);
    assert.match(wairoa, /\/blog\/hazardous-tree-removal-gisborne-5-signs-dangerous-tree/);
    assert.match(wairoa, /when a Wairoa tree should come out/);
    assert.match(wairoa, /\/blog\/why-regular-tree-pruning-protects-your-home-gisborne/);
  });

  it("keeps /home as a duplicate homepage with the canonical already on /", () => {
    const home = read("client/src/pages/Home.tsx");
    const app = read("client/src/App.tsx");
    assert.match(app, /path="\/home"/);
    assert.match(home, /canonicalUrl="https:\/\/www\.treemarkables\.co\.nz\/"/);
  });
});
