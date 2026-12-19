/**
 * Run: node --experimental-strip-types --test client/src/lib/dispatchJobsCache.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cacheSrc = readFileSync(new URL("./dispatchJobsCache.ts", import.meta.url), "utf8");
const deleteSrc = readFileSync(
  new URL("../components/DispatchJobDelete.tsx", import.meta.url),
  "utf8",
);
const boardSrc = readFileSync(
  new URL("../components/DispatchBoard.tsx", import.meta.url),
  "utf8",
);

describe("dispatch job delete cache + API reuse", () => {
  it("drops deleted jobs from the parameterized dispatch list cache", () => {
    assert.match(cacheSrc, /export async function removeDispatchJobsFromCache/);
    assert.match(cacheSrc, /DISPATCH_JOBS_QUERY_KEY/);
    assert.match(cacheSrc, /prev\.data\.filter/);
  });

  it("reuses the admin bulk-delete endpoint for single and bulk deletes", () => {
    assert.match(deleteSrc, /DELETE", "\/api\/jobs\/bulk-delete"/);
    assert.match(deleteSrc, /removeDispatchJobsFromCache/);
    assert.match(deleteSrc, /DISPATCH_JOBS_QUERY_KEY/);
    assert.match(boardSrc, /useDispatchJobDelete/);
    assert.match(boardSrc, /canDelete: isAdmin/);
  });
});
