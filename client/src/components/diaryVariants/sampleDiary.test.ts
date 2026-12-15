/**
 * Run: node --experimental-strip-types --test client/src/components/diaryVariants/sampleDiary.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DIARY_VARIANT_IDS,
  SAMPLE_DIARY,
  kindLabel,
  parseDiaryVariant,
} from "./sampleDiary.ts";

describe("diary layout sample", () => {
  it("offers five layouts and ignores anything else", () => {
    assert.deepEqual([...DIARY_VARIANT_IDS], [1, 2, 3, 4, 5]);
    assert.equal(parseDiaryVariant("3"), 3);
    assert.equal(parseDiaryVariant("0"), null);
    assert.equal(parseDiaryVariant("6"), null);
    assert.equal(parseDiaryVariant(null), null);
  });

  it("includes the job story the layouts have to show apart", () => {
    const labels = SAMPLE_DIARY.map(kindLabel);
    assert.ok(labels.includes("Email received"));
    assert.ok(labels.includes("Email sent"));
    assert.ok(labels.includes("SMS received"));
    assert.ok(labels.includes("SMS sent"));
    assert.ok(labels.includes("Quote sent"));
    assert.ok(labels.includes("Invoice created"));
    assert.ok(labels.includes("Sent to Xero"));
    assert.ok(labels.includes("Paid"));
    assert.ok(labels.includes("Note"));
    assert.ok(labels.includes("Call received"));
    assert.ok(labels.includes("Photo"));
    assert.ok(labels.includes("Status"));
    assert.equal(SAMPLE_DIARY.filter((item) => item.needsReply).length, 1);
    const stages = SAMPLE_DIARY.filter((item) => item.kind === "invoice").map(
      (item) => item.invoiceStage,
    );
    assert.deepEqual(stages, ["created", "xero", "paid"]);
  });
});
