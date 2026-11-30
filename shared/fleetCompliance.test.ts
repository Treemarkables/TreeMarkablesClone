/**
 * Run: node --experimental-strip-types --test shared/fleetCompliance.test.ts
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addCalendarDays,
  averageDailyKm,
  buildFleetAlerts,
  calendarDaysUntil,
  crossedRucThresholds,
  estimateDaysLeft,
  kmLeft,
  parseRucPurchaseInput,
  parseWholeKm,
  rucDetail,
  rucReminderKey,
  rucWarningCopy,
  sumNzd,
} from "./fleetCompliance.ts";

describe("km left", () => {
  it("subtracts the current odometer from the licence end", () => {
    assert.equal(kmLeft(150000, 149580), 420);
    assert.equal(kmLeft(100000, 100000), 0);
    assert.equal(kmLeft(100000, 100040), -40);
  });

  it("stays unknown until both readings exist", () => {
    assert.equal(kmLeft(null, 1000), null);
    assert.equal(kmLeft(5000, null), null);
    assert.equal(kmLeft(undefined, undefined), null);
  });
});

describe("RUC thresholds", () => {
  it("fires 1000 while still above 500", () => {
    assert.deepEqual(crossedRucThresholds(1000), [1000]);
    assert.deepEqual(crossedRucThresholds(800), [1000]);
    assert.deepEqual(crossedRucThresholds(501), [1000]);
  });

  it("fires 1000 and 500 once 500 km or less remain", () => {
    assert.deepEqual(crossedRucThresholds(500), [1000, 500]);
    assert.deepEqual(crossedRucThresholds(1), [1000, 500]);
  });

  it("fires only the used-up alert at 0 and below", () => {
    assert.deepEqual(crossedRucThresholds(0), [0]);
    assert.deepEqual(crossedRucThresholds(-12), [0]);
  });

  it("fires nothing above 1000 km", () => {
    assert.deepEqual(crossedRucThresholds(1001), []);
    assert.deepEqual(crossedRucThresholds(20000), []);
  });

  it("keys the reminder on the licence end km so a purchase re-arms it", () => {
    assert.equal(rucReminderKey(150000), "150000");
    assert.notEqual(rucReminderKey(150000), rucReminderKey(165000));
  });
});

describe("average daily km", () => {
  const now = new Date("2026-11-30T00:00:00Z");

  it("needs two readings at least a week apart inside 60 days", () => {
    assert.equal(averageDailyKm([{ km: 1000, readAt: "2026-11-01T00:00:00Z" }], now), null);
    assert.equal(
      averageDailyKm(
        [
          { km: 1000, readAt: "2026-11-20T00:00:00Z" },
          { km: 1400, readAt: "2026-11-26T00:00:00Z" },
        ],
        now,
      ),
      null,
    );
  });

  it("ignores readings older than about 60 days", () => {
    const avg = averageDailyKm(
      [
        { km: 0, readAt: "2026-08-01T00:00:00Z" },
        { km: 10000, readAt: "2026-10-01T00:00:00Z" },
        { km: 11200, readAt: "2026-11-30T00:00:00Z" },
      ],
      now,
    );
    assert.equal(avg, 1200 / 60);
  });

  it("uses the rise from the earliest to the latest reading in the window", () => {
    const avg = averageDailyKm(
      [
        { km: 10000, readAt: "2026-10-01T00:00:00Z" },
        { km: 13600, readAt: "2026-11-30T00:00:00Z" },
      ],
      now,
    );
    assert.equal(avg, 3600 / 60);
    assert.equal(estimateDaysLeft(420, avg), 7);
  });

  it("does not estimate once the licence is used up or the truck is not moving", () => {
    assert.equal(estimateDaysLeft(0, 50), null);
    assert.equal(estimateDaysLeft(-10, 50), null);
    assert.equal(estimateDaysLeft(100, null), null);
    assert.equal(
      averageDailyKm(
        [
          { km: 5000, readAt: "2026-10-01T00:00:00Z" },
          { km: 5000, readAt: "2026-11-30T00:00:00Z" },
        ],
        now,
      ),
      null,
    );
  });
});

describe("warning copy", () => {
  it("says how many days are left when the average is known", () => {
    const detail = rucDetail(420, 12, "2026-12-12");
    assert.equal(detail, "Road User Charges: 420 km left, about 12 days left (around 12 Dec 2026)");
    const copy = rucWarningCopy({
      vehicleName: "Chipper truck",
      registrationNumber: "GHT483",
      kilometresLeft: 420,
      licenceEndKm: 150000,
      daysLeft: 12,
      estimateNz: "2026-12-12",
    });
    assert.equal(copy.title, "Road User Charges running low");
    assert.match(copy.message, /Chipper truck \(GHT483\)/);
    assert.match(copy.message, /about 12 days left/);
    assert.equal(copy.priority, "high");
  });

  it("marks a used-up licence as urgent without a day estimate", () => {
    const copy = rucWarningCopy({
      vehicleName: "Chipper truck",
      kilometresLeft: -40,
      licenceEndKm: 150000,
      daysLeft: null,
      estimateNz: null,
    });
    assert.equal(copy.title, "Road User Charges used up");
    assert.match(copy.message, /40 km over the licence/);
    assert.equal(copy.priority, "urgent");
  });
});

describe("Today fleet alerts", () => {
  const now = new Date("2026-11-30T00:00:00Z");

  it("surfaces a WOF inside the horizon and an RUC warning with days left", () => {
    const alerts = buildFleetAlerts({
      equipment: [
        {
          id: "truck",
          name: "Chipper truck",
          registrationNumber: "GHT483",
          wofExpiryDate: "2026-12-10T00:00:00Z",
          paysRuc: true,
          rucLicenceEndKm: 150420,
          currentOdometerKm: 150000,
        },
        {
          id: "saw",
          name: "Chainsaw",
          paysRuc: false,
          wofExpiryDate: "2027-06-01T00:00:00Z",
        },
      ],
      readingsByEquipmentId: {
        truck: [
          { km: 148200, readAt: "2026-10-01T00:00:00Z" },
          { km: 150000, readAt: "2026-11-30T00:00:00Z" },
        ],
      },
      now,
      todayNz: "2026-11-30",
    });
    const wof = alerts.find((alert) => alert.kind === "wof");
    const ruc = alerts.find((alert) => alert.kind === "ruc");
    assert.ok(wof);
    assert.match(wof.detail, /Warrant of Fitness expires in 10 days/);
    assert.equal(wof.daysLeft, 10);
    assert.ok(ruc);
    assert.equal(ruc.kmLeft, 420);
    assert.match(ruc.detail, /420 km left/);
    assert.match(ruc.detail, /about \d+ days left/);
    assert.equal(alerts.some((alert) => alert.equipmentId === "saw"), false);
  });

  it("counts calendar days in New Zealand, not the raw UTC date", () => {
    assert.equal(calendarDaysUntil("2026-12-10", "2026-11-30"), 10);
    assert.equal(addCalendarDays("2026-11-30", 12), "2026-12-12");
  });
});

describe("RUC purchase input", () => {
  it("accepts a licence end with optional cost, date and odometer", () => {
    const parsed = parseRucPurchaseInput({
      licenceEndKm: "160000",
      cost: "245.50",
      purchaseDate: "2026-11-30",
      odometerKm: 151200,
    });
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(parsed.value.licenceEndKm, 160000);
    assert.equal(parsed.value.cost, "245.50");
    assert.equal(parsed.value.odometerKm, 151200);
    assert.ok(parsed.value.purchaseDate instanceof Date);
  });

  it("rejects a missing licence end and a fractional odometer", () => {
    assert.equal(parseRucPurchaseInput({ licenceEndKm: "" }).ok, false);
    assert.equal(parseWholeKm("12.5"), null);
    assert.equal(parseRucPurchaseInput({ licenceEndKm: 10, odometerKm: "12.5" }).ok, false);
    assert.equal(parseRucPurchaseInput({ licenceEndKm: 10, cost: "-1" }).ok, false);
  });

  it("adds NZD in cents", () => {
    assert.equal(sumNzd(["10.10", "10.20", null]), "20.30");
  });
});
