/**
 * How the New Work Order customer picker decides that an existing customer
 * matches what was typed.
 *
 * The picker used to require the whole search string to be a substring of
 * the customer name (or address). "Mark Karalus" then missed the customer
 * stored as "Mark", and "0273326684" missed the same person stored as
 * "+64273326684". Both looked like "no existing customers".
 *
 * A search matches when any word hits the name, email, address, or phone,
 * or when the digits are the same mobile/landline in local or +64 form.
 * Ranking prefers a name that contains more of the words, so the closest
 * record stays at the top of a short result list.
 */

const FOLD_GROUPS: ReadonlyArray<readonly [string, string]> = [
  ["àáâãäåā", "a"],
  ["èéêëē", "e"],
  ["ìíîïī", "i"],
  ["òóôõöō", "o"],
  ["ùúûüū", "u"],
];

export const SEARCH_FOLD_FROM = FOLD_GROUPS.map(([from]) => from).join("");
export const SEARCH_FOLD_TO = FOLD_GROUPS.map(([from, to]) => to.repeat(from.length)).join("");

if (SEARCH_FOLD_FROM.length !== SEARCH_FOLD_TO.length) {
  throw new Error("Customer search fold maps must be the same length");
}

/** Server caps a typeahead search so the picker never downloads the whole book. */
export const CUSTOMER_SEARCH_RESULT_LIMIT = 50;

export interface CustomerSearchFields {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  address?: string | null;
}

export interface CustomerSearchPlan {
  /** Lowercased, accent-folded words of at least 2 characters. */
  tokens: string[];
  /** Last 8 digits when the query contains a phone-length number, else null. */
  phoneKey: string | null;
  /** LIKE patterns (already escaped) for each token, including the % wildcards. */
  likePatterns: string[];
}

export function foldSearchText(value: string): string {
  let out = "";
  for (const ch of value.toLowerCase()) {
    const index = SEARCH_FOLD_FROM.indexOf(ch);
    out += index >= 0 ? SEARCH_FOLD_TO[index] : ch;
  }
  return out;
}

export function likeContainsPattern(token: string): string {
  const escaped = token.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  return `%${escaped}%`;
}

export function customerSearchPlan(query: string): CustomerSearchPlan {
  const folded = foldSearchText(query).replace(/\s+/g, " ").trim();
  const digits = query.replace(/\D/g, "");
  const phoneKey = digits.length >= 7 ? digits.slice(-8) : null;
  const tokens = folded.split(" ").filter((word) => {
    if (word.length < 2) return false;
    // A phone query is matched on its digits. The pieces ("027", "332") would
    // otherwise hit unrelated numbers.
    if (phoneKey && !/[a-z]/.test(word)) return false;
    return true;
  });
  return {
    tokens,
    phoneKey,
    likePatterns: tokens.map(likeContainsPattern),
  };
}

function foldedName(customer: CustomerSearchFields): string {
  return foldSearchText(customer.name ?? "");
}

function foldedOther(customer: CustomerSearchFields): string {
  return foldSearchText(
    [customer.email, customer.address, customer.phone, customer.mobile]
      .filter((part) => part != null && part !== "")
      .join(" "),
  );
}

function phoneMatches(customer: CustomerSearchFields, phoneKey: string): boolean {
  return [customer.phone, customer.mobile].some((value) => {
    const digits = (value ?? "").replace(/\D/g, "");
    return digits.endsWith(phoneKey);
  });
}

/** True when this customer should appear for the typed search. */
export function customerMatchesSearch(customer: CustomerSearchFields, query: string): boolean {
  const plan = customerSearchPlan(query);
  if (plan.tokens.length === 0 && !plan.phoneKey) return false;
  const name = foldedName(customer);
  const other = foldedOther(customer);
  if (plan.tokens.some((token) => name.includes(token) || other.includes(token))) return true;
  if (plan.phoneKey && phoneMatches(customer, plan.phoneKey)) return true;
  return false;
}

/**
 * Higher is a closer match. Name hits outrank the same word found only in
 * the address or email, and a phone hit outranks a single shared word.
 */
export function customerSearchRank(customer: CustomerSearchFields, query: string): number {
  const plan = customerSearchPlan(query);
  const name = foldedName(customer);
  const other = foldedOther(customer);
  let score = 0;
  for (const token of plan.tokens) {
    if (name.includes(token)) score += 2;
    if (other.includes(token)) score += 1;
  }
  if (plan.phoneKey && phoneMatches(customer, plan.phoneKey)) score += 3;
  return score;
}

/**
 * URL the New Work Order picker calls.
 * An empty box loads the first page of active customers (so the list is not
 * blank before anyone types). Two or more characters search the whole book
 * through GET /api/customers?search=, which applies customerMatchesSearch.
 */
export function customerPickerUrl(search: string): string {
  const query = search.trim();
  if (query.length < 2) {
    return "/api/customers?limit=50&offset=0&filter=active&sort=name";
  }
  return `/api/customers?search=${encodeURIComponent(query)}`;
}
