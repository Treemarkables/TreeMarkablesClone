/**
 * Run: node --experimental-strip-types --test client/src/lib/dispatchJobsCache.test.ts
 */
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { queryClient } from "./queryClient.ts";
import {
  DISPATCH_JOBS_QUERY_KEY,
  removeDispatchJobsFromCache,
} from "./dispatchJobsCache.ts";

describe("removeDispatchJobsFromCache", () => {
  beforeEach(() => {
    queryClient.clear();
  });

  it("drops deleted jobs from the dispatch list cache immediately", async () => {
    queryClient.setQueryData([DISPATCH_JOBS_QUERY_KEY], {
      success: true,
      data: [
        { id: "job-a", title: "Keep" },
        { id: "job-b", title: "Delete me" },
        { id: "job-c", title: "Also delete" },
      ],
    });

    await removeDispatchJobsFromCache(["job-b", "job-c"]);

    const cached = queryClient.getQueryData<{
      data: Array<{ id: string }>;
    }>([DISPATCH_JOBS_QUERY_KEY]);
    assert.deepEqual(
      cached?.data.map((job) => job.id),
      ["job-a"],
    );
  });

  it("leaves the cache alone when there is nothing to remove", async () => {
    queryClient.setQueryData([DISPATCH_JOBS_QUERY_KEY], {
      success: true,
      data: [{ id: "job-a" }],
    });

    await removeDispatchJobsFromCache([]);

    const cached = queryClient.getQueryData<{
      data: Array<{ id: string }>;
    }>([DISPATCH_JOBS_QUERY_KEY]);
    assert.equal(cached?.data.length, 1);
  });
});
