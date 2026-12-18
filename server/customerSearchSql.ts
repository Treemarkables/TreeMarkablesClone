/**
 * SQL for customerSearchPlan / customerMatchesSearch / customerSearchRank.
 * The shared tests lock the matching rules; this file is the same rules in
 * Postgres so the New Work Order picker does not have to download every customer.
 */
import { or, sql, type SQL } from "drizzle-orm";
import * as schema from "@shared/schema";
import {
  SEARCH_FOLD_FROM,
  SEARCH_FOLD_TO,
  customerSearchPlan,
} from "@shared/customerSearch";

function folded(column: SQL | unknown): SQL {
  return sql`translate(lower(coalesce(${column}, '')), ${SEARCH_FOLD_FROM}, ${SEARCH_FOLD_TO})`;
}

function tokenHits(pattern: string): SQL {
  const name = folded(schema.customers.name);
  const email = folded(schema.customers.email);
  const address = folded(schema.customers.address);
  const phone = folded(schema.customers.phone);
  const mobile = folded(schema.customers.mobile);
  return sql`(
    ${name} LIKE ${pattern} ESCAPE '\\'
    OR ${email} LIKE ${pattern} ESCAPE '\\'
    OR ${address} LIKE ${pattern} ESCAPE '\\'
    OR ${phone} LIKE ${pattern} ESCAPE '\\'
    OR ${mobile} LIKE ${pattern} ESCAPE '\\'
  )`;
}

function phoneHits(phoneKey: string): SQL {
  const last8 = (column: unknown) =>
    sql`right(regexp_replace(coalesce(${column}, ''), '[^0-9]', '', 'g'), 8) = ${phoneKey}`;
  return sql`(
    ${last8(schema.customers.phone)}
    OR ${last8(schema.customers.mobile)}
    OR ${last8(schema.customers.normalizedPhone)}
  )`;
}

function anyOf(parts: SQL[]): SQL | undefined {
  if (parts.length === 0) return undefined;
  if (parts.length === 1) return parts[0];
  return or(...parts);
}

/** WHERE clause for a typed search. Undefined when the query is too short to search. */
export function customerSearchWhere(query: string): SQL | undefined {
  const plan = customerSearchPlan(query);
  const parts: SQL[] = plan.likePatterns.map((pattern) => tokenHits(pattern));
  if (plan.phoneKey) parts.push(phoneHits(plan.phoneKey));
  return anyOf(parts);
}

/**
 * Relevance score. Same weights as customerSearchRank: +2 per word in the
 * name, +1 per word elsewhere, +3 for a phone match.
 */
export function customerSearchRankExpr(query: string): SQL | undefined {
  const plan = customerSearchPlan(query);
  const scores: SQL[] = [];
  for (const pattern of plan.likePatterns) {
    const name = folded(schema.customers.name);
    const email = folded(schema.customers.email);
    const address = folded(schema.customers.address);
    const phone = folded(schema.customers.phone);
    const mobile = folded(schema.customers.mobile);
    scores.push(sql`(CASE WHEN ${name} LIKE ${pattern} ESCAPE '\\' THEN 2 ELSE 0 END)`);
    scores.push(
      sql`(CASE WHEN ${email} LIKE ${pattern} ESCAPE '\\' OR ${address} LIKE ${pattern} ESCAPE '\\' OR ${phone} LIKE ${pattern} ESCAPE '\\' OR ${mobile} LIKE ${pattern} ESCAPE '\\' THEN 1 ELSE 0 END)`,
    );
  }
  if (plan.phoneKey) {
    scores.push(sql`(CASE WHEN ${phoneHits(plan.phoneKey)} THEN 3 ELSE 0 END)`);
  }
  if (scores.length === 0) return undefined;
  return sql`(${sql.join(scores, sql` + `)})`;
}
