import { and, desc, eq, gte, isNull, lt, or } from "drizzle-orm";
import { db } from "../db";
import * as schema from "@shared/schema";
import { currentBusinessId, withTenant } from "../tenancy/tenantStore";
import {
  buildFleetAlerts,
  parseRucPurchaseInput,
  sumNzd,
  RUC_LOOKBACK_DAYS,
  type FleetAlert,
  type ParsedRucPurchase,
} from "@shared/fleetCompliance";

export type OdometerSource = "prestart" | "manual" | "ruc_purchase";

function businessFor(row: { businessId: string | null }): string | null {
  return row.businessId ?? currentBusinessId() ?? null;
}

/**
 * Advance a RUC vehicle's odometer when the reading is higher than the one
 * stored, and keep the reading so average daily km can be calculated.
 * Lower readings are ignored. Vehicles that do not pay RUC are left alone.
 */
export async function recordHigherOdometer(input: {
  equipmentId: string;
  km: number;
  source: OdometerSource;
  readAt?: Date;
}): Promise<{ advanced: boolean; currentOdometerKm: number | null }> {
  const [row] = await db
    .select()
    .from(schema.equipment)
    .where(eq(schema.equipment.id, input.equipmentId));
  if (!row || !row.paysRuc) {
    return { advanced: false, currentOdometerKm: row?.currentOdometerKm ?? null };
  }
  if (!Number.isInteger(input.km) || input.km < 0) {
    return { advanced: false, currentOdometerKm: row.currentOdometerKm };
  }

  const readAt = input.readAt ?? new Date();
  const advanced = await db
    .update(schema.equipment)
    .set({
      currentOdometerKm: input.km,
      odometerUpdatedAt: readAt,
      updatedAt: new Date(),
    })
    .where(and(
      eq(schema.equipment.id, row.id),
      or(isNull(schema.equipment.currentOdometerKm), lt(schema.equipment.currentOdometerKm, input.km)),
    ))
    .returning({ id: schema.equipment.id });

  if (advanced.length === 0) {
    return { advanced: false, currentOdometerKm: row.currentOdometerKm };
  }

  const businessId = businessFor(row);
  await db.insert(schema.equipmentOdometerReadings).values({
    ...withTenant({
      equipmentId: row.id,
      km: input.km,
      readAt,
      source: input.source,
    }),
    businessId,
  });

  return { advanced: true, currentOdometerKm: input.km };
}

export async function listRucPurchases(equipmentId: string): Promise<{
  purchases: schema.RucPurchase[];
  totalSpendNzd: string;
}> {
  const purchases = await db
    .select()
    .from(schema.rucPurchases)
    .where(eq(schema.rucPurchases.equipmentId, equipmentId))
    .orderBy(desc(schema.rucPurchases.createdAt));
  return {
    purchases,
    totalSpendNzd: sumNzd(purchases.map((row) => row.cost)),
  };
}

export async function recordRucPurchase(
  equipmentId: string,
  raw: {
    licenceEndKm: unknown;
    cost?: unknown;
    purchaseDate?: unknown;
    odometerKm?: unknown;
  },
): Promise<
  | { ok: false; status: number; message: string }
  | {
      ok: true;
      purchase: schema.RucPurchase;
      equipment: schema.Equipment;
      purchases: schema.RucPurchase[];
      totalSpendNzd: string;
    }
> {
  const parsed = parseRucPurchaseInput(raw);
  if (!parsed.ok) return { ok: false, status: 400, message: parsed.message };

  const [existing] = await db
    .select()
    .from(schema.equipment)
    .where(eq(schema.equipment.id, equipmentId));
  if (!existing) return { ok: false, status: 404, message: "Equipment not found" };

  const sessionBusinessId = currentBusinessId();
  if (sessionBusinessId && existing.businessId && existing.businessId !== sessionBusinessId) {
    return { ok: false, status: 404, message: "Equipment not found" };
  }

  const value: ParsedRucPurchase = parsed.value;
  const businessId = businessFor(existing);
  const [purchase] = await db
    .insert(schema.rucPurchases)
    .values({
      ...withTenant({
        equipmentId,
        licenceEndKm: value.licenceEndKm,
        cost: value.cost,
        purchaseDate: value.purchaseDate,
        odometerKm: value.odometerKm,
      }),
      businessId,
    })
    .returning();

  await db
    .update(schema.equipment)
    .set({
      paysRuc: true,
      rucLicenceEndKm: value.licenceEndKm,
      updatedAt: new Date(),
    })
    .where(eq(schema.equipment.id, equipmentId));

  if (value.odometerKm != null) {
    await recordHigherOdometer({
      equipmentId,
      km: value.odometerKm,
      source: "ruc_purchase",
      readAt: value.purchaseDate ?? new Date(),
    });
  }

  const [equipment] = await db
    .select()
    .from(schema.equipment)
    .where(eq(schema.equipment.id, equipmentId));
  if (!equipment) return { ok: false, status: 404, message: "Equipment not found" };
  const history = await listRucPurchases(equipmentId);
  return {
    ok: true,
    purchase,
    equipment,
    purchases: history.purchases,
    totalSpendNzd: history.totalSpendNzd,
  };
}

export async function loadFleetAlerts(): Promise<FleetAlert[]> {
  const equipmentRows = await db.select().from(schema.equipment);
  const since = new Date(Date.now() - RUC_LOOKBACK_DAYS * 86400000);
  const readings = await db
    .select()
    .from(schema.equipmentOdometerReadings)
    .where(gte(schema.equipmentOdometerReadings.readAt, since));
  const readingsByEquipmentId: Record<string, Array<{ km: number; readAt: Date }>> = {};
  for (const row of readings) {
    const list = readingsByEquipmentId[row.equipmentId] ?? [];
    list.push({ km: row.km, readAt: row.readAt });
    readingsByEquipmentId[row.equipmentId] = list;
  }
  return buildFleetAlerts({
    equipment: equipmentRows,
    readingsByEquipmentId,
    now: new Date(),
  });
}
