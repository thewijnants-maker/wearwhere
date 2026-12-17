const MERCHANT_HOSTS = Object.freeze({
  "wear-me-bangkok": "wearmebkk.com",
  "formal-affair": "www.formalaffairbkk.com",
  penderie: "www.penderie.co"
});

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;
}

function normalizeUrl(raw, merchant) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port) throw new Error("UNSAFE_URL");
  const expectedHost = MERCHANT_HOSTS[merchant];
  if (!expectedHost || url.hostname !== expectedHost) throw new Error("SOURCE_HOST_MISMATCH");
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  return url.toString();
}

export function normalize(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("BAD_RECORD");
  const merchant = String(input.merchant || "").trim();
  const itemId = String(input.item_id || "").trim();
  if (!Object.hasOwn(MERCHANT_HOSTS, merchant) ||
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(itemId)) throw new Error("BAD_KEY");
  const title = String(input.title || "").trim();
  if (!title || title.length > 200 || !validDate(input.checked_on)) throw new Error("BAD_FIELDS");
  if (input.availability !== "unknown" ||
      input.image_rights !== "unverified" ||
      input.image_url != null) throw new Error("UNSUPPORTED_AVAILABILITY_OR_RIGHTS");
  if (!Number.isSafeInteger(input.rental_thb) || input.rental_thb <= 0) throw new Error("BAD_THB");
  const sourceUrl = normalizeUrl(input.source_url, merchant);
  return {
    key: merchant + ":" + itemId,
    merchant,
    item_id: itemId,
    source_url: sourceUrl,
    title,
    rental_thb: input.rental_thb,
    checked_on: input.checked_on,
    availability: "unknown",
    availability_date: null,
    image_rights: "unverified",
    image_url: null,
    qa: "pending_independent_review",
    stage: "internal_only"
  };
}

export function stage(inputs, prior = []) {
  const records = new Map(prior.map((row) => [row.key, row]));
  const pending = new Map();
  const conflicts = new Set();
  const result = { accepted: 0, inserted: 0, updated: 0, unchanged: 0, duplicates: 0, rejected: [] };
  inputs.forEach((raw, index) => {
    try {
      const row = normalize(raw);
      if (conflicts.has(row.key)) throw new Error("CONFLICTING_BATCH_RECORD");
      const existing = pending.get(row.key);
      if (existing && JSON.stringify(existing.row) !== JSON.stringify(row)) {
        pending.delete(row.key);
        conflicts.add(row.key);
        result.rejected.push({ index: existing.index, reason: "CONFLICTING_BATCH_RECORD" });
        throw new Error("CONFLICTING_BATCH_RECORD");
      }
      if (existing) { result.duplicates += 1; return; }
      pending.set(row.key, { row, index });
    } catch (error) {
      result.rejected.push({ index, reason: error.message });
    }
  });
  for (const { row, index } of pending.values()) {
    const existing = records.get(row.key);
    if (existing && (existing.checked_on > row.checked_on ||
        (existing.checked_on === row.checked_on && JSON.stringify(existing) !== JSON.stringify(row)))) {
      result.rejected.push({ index, reason: "STALE_OR_CONFLICTING_CHECKPOINT" });
      continue;
    }
    result.accepted += 1;
    if (existing && JSON.stringify(existing) === JSON.stringify(row)) result.unchanged += 1;
    else {
      records.set(row.key, row);
      result[existing ? "updated" : "inserted"] += 1;
    }
  }
  return { ...result, records: [...records.values()] };
}

export function mayRetry({ httpStatus, retryCount, priorEffectsKnown, quotaAvailable }) {
  const transient = httpStatus === 429 || [502, 503, 504].includes(httpStatus);
  return Boolean(priorEffectsKnown && quotaAvailable && transient &&
    Number.isInteger(retryCount) && retryCount >= 0 && retryCount < 2);
}
