import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  cleanEquipmentSelection,
  complianceWarnings,
  equipmentWarningMessages,
  findEquipmentClashes,
  legacyEquipmentLabels,
  matchLabelToRegister,
  resolveJobEquipment,
  type EquipmentRegisterRef,
} from "./jobEquipmentLinks.ts";

const TODAY = "2026-12-09";

function item(partial: Partial<EquipmentRegisterRef> & Pick<EquipmentRegisterRef, "id" | "name">): EquipmentRegisterRef {
  return { isActive: true, ...partial };
}

describe("match equipment text to the register", () => {
  const register = [
    item({ id: "chipper-1", name: "Bandit chipper", registrationNumber: "ABC123" }),
    item({ id: "truck-1", name: "16m bucket truck" }),
    item({ id: "truck-2", name: "big truck" }),
    item({ id: "saw", name: "Chainsaw", isActive: false }),
  ];

  it("links an exact name and an exact rego", () => {
    assert.equal(matchLabelToRegister("bandit chipper", register)?.id, "chipper-1");
    assert.equal(matchLabelToRegister("ABC123", register)?.id, "chipper-1");
    assert.equal(matchLabelToRegister("big truck", register)?.id, "truck-2");
  });

  it("links a catalogue phrase only when one register name contains it", () => {
    assert.equal(matchLabelToRegister("chipper", register)?.id, "chipper-1");
    assert.equal(matchLabelToRegister("bucket truck", register)?.id, "truck-1");
  });

  it("keeps ambiguous and short text unmatched", () => {
    const twoChippers = [
      ...register,
      item({ id: "chipper-2", name: "Vermeer chipper" }),
    ];
    assert.equal(matchLabelToRegister("chipper", twoChippers), null);
    assert.equal(matchLabelToRegister("truck", register), null);
    assert.equal(matchLabelToRegister("saw", [item({ id: "a", name: "Chainsaw" })]), null);
    assert.equal(matchLabelToRegister("Chainsaw", register), null);
  });
});

describe("resolve job equipment", () => {
  const register = [
    item({
      id: "chipper-1",
      name: "Bandit chipper",
      registrationExpiryDate: "2026-12-01",
    }),
    item({ id: "ladder-1", name: "Orchard ladder" }),
  ];

  it("shows legacy text and matches it when that is safe", () => {
    const items = resolveJobEquipment({
      backfilled: false,
      links: [],
      legacy: {
        equipment: ["chipper", "orchard ladder", "hedge kit"],
        equipmentChecklist: [{ equipment: "Bandit chipper" }],
      },
      register,
      today: TODAY,
      jobDates: ["2026-12-16"],
    });
    assert.deepEqual(
      items.map((entry) => [entry.kind, entry.label, entry.equipmentId]),
      [
        ["register", "Bandit chipper", "chipper-1"],
        ["register", "Orchard ladder", "ladder-1"],
        ["other", "hedge kit", null],
      ],
    );
    assert.equal(items[0].persisted, false);
    assert.equal(items[0].compliance.length, 1);
    assert.match(items[0].compliance[0].message, /Rego overdue/);
  });

  it("does not bring legacy text back once the job has been saved", () => {
    const cleared = resolveJobEquipment({
      backfilled: true,
      links: [],
      legacy: { equipment: ["chipper", "hedge kit"] },
      register,
      today: TODAY,
      jobDates: [],
    });
    assert.deepEqual(cleared, []);

    const items = resolveJobEquipment({
      backfilled: true,
      links: [{ equipmentId: "ladder-1", otherLabel: null }],
      legacy: { equipment: ["chipper", "hedge kit"] },
      register,
      today: TODAY,
      jobDates: [],
    });
    assert.deepEqual(items.map((entry) => entry.label), ["Orchard ladder"]);
    assert.equal(items[0].persisted, true);
  });

  it("keeps unmatched checklist names", () => {
    assert.deepEqual(legacyEquipmentLabels({
      equipment: [" chipper ", "chipper"],
      equipmentChecklist: ["Ropes", { equipment: "ropes" }],
    }), ["Ropes", "chipper"]);
  });
});

describe("compliance and clashes", () => {
  const chipper = item({
    id: "chipper-1",
    name: "Bandit chipper",
    registrationExpiryDate: "2026-12-12",
    wofExpiryDate: "2026-12-20",
    nextMaintenanceDate: "2026-11-01",
  });

  it("warns when a date is overdue or before the job finishes", () => {
    const warnings = complianceWarnings(chipper, TODAY, ["2026-12-09", "2026-12-16"]);
    const kinds = warnings.map((warning) => warning.kind);
    assert.deepEqual(kinds, ["rego", "service"]);
    assert.equal(warnings[0].overdue, false);
    assert.match(warnings[0].message, /before this job \(2026-12-16\)/);
    assert.equal(warnings[1].overdue, true);
  });

  it("stays quiet when the date covers the job day", () => {
    assert.deepEqual(
      complianceWarnings(
        item({ id: "ute", name: "Ute", registrationExpiryDate: "2026-12-09" }),
        TODAY,
        ["2026-12-09"],
      ),
      [],
    );
  });

  it("flags the same equipment on two jobs the same day, and skips a cancelled job", () => {
    const clashes = findEquipmentClashes([
      {
        id: "job-a",
        label: "#1 Site A",
        status: "scheduled",
        dates: ["2026-12-09"],
        items: [{ equipmentId: "chipper-1", label: "Bandit chipper" }],
      },
      {
        id: "job-b",
        label: "#2 Site B",
        status: "work_order",
        dates: ["2026-12-09", "2026-12-10"],
        items: [{ equipmentId: "chipper-1", label: "Bandit chipper" }],
      },
      {
        id: "job-c",
        label: "#3 Cancelled",
        status: "cancelled",
        dates: ["2026-12-09"],
        items: [{ equipmentId: "chipper-1", label: "Bandit chipper" }],
      },
      {
        id: "job-d",
        label: "#4 Other day",
        status: "scheduled",
        dates: ["2026-12-11"],
        items: [{ equipmentId: "chipper-1", label: "Bandit chipper" }],
      },
    ]);
    assert.equal(clashes.get("job-a")?.length, 1);
    assert.equal(clashes.get("job-a")?.[0].otherJobId, "job-b");
    assert.deepEqual(clashes.get("job-a")?.[0].dates, ["2026-12-09"]);
    assert.equal(clashes.has("job-c"), false);
    assert.equal(clashes.has("job-d"), false);
    const messages = equipmentWarningMessages(
      [{ compliance: complianceWarnings(chipper, TODAY, ["2026-12-09"]) }],
      clashes.get("job-a") ?? [],
    );
    assert.equal(messages.some((message) => message.includes("#2 Site B")), true);
  });
});

describe("selection cleanup", () => {
  it("drops blanks and duplicate other labels", () => {
    assert.deepEqual(
      cleanEquipmentSelection({
        equipmentIds: ["a", "a", " "],
        otherLabels: [" Hedge kit ", "hedge kit", ""],
      }),
      { equipmentIds: ["a"], otherLabels: ["Hedge kit"] },
    );
  });
});
