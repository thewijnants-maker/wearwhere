import test from "node:test";
import assert from "node:assert/strict";
import { mayRetry, stage } from "../src/stageInventory.mjs";

const base = {
  merchant: "formal-affair",
  item_id: "blair-sequin-dress",
  source_url: "https://www.formalaffairbkk.com/products/blair-sequin-dress?utm_source=test",
  title: "Blair Sequin Dress",
  rental_thb: 3900,
  checked_on: "2026-12-18",
  availability: "unknown",
  image_rights: "unverified",
  image_url: null
};

test("first stage and replay are idempotent", () => {
  const first = stage([base]);
  assert.deepEqual([first.inserted, first.rejected.length], [1, 0]);
  assert.equal(first.records[0].source_url, "https://www.formalaffairbkk.com/products/blair-sequin-dress");
  const replay = stage([base, base], first.records);
  assert.deepEqual([replay.inserted, replay.updated, replay.unchanged, replay.duplicates], [0, 0, 1, 1]);
});

test("unsafe claims and URLs fail closed", () => {
  const result = stage([
    { ...base, availability: "available" },
    { ...base, item_id: "rights", image_url: "https://example.com/a.jpg" },
    { ...base, item_id: "host", source_url: "https://evil.example/a" },
    { ...base, item_id: "port", source_url: "https://www.formalaffairbkk.com:444/a" },
    { ...base, item_id: "date", checked_on: "2026-02-31" },
    { ...base, item_id: "price", rental_thb: -1 }
  ]);
  assert.deepEqual(result.rejected.map((x) => x.reason), [
    "UNSUPPORTED_AVAILABILITY_OR_RIGHTS",
    "UNSUPPORTED_AVAILABILITY_OR_RIGHTS",
    "SOURCE_HOST_MISMATCH",
    "UNSAFE_URL",
    "BAD_FIELDS",
    "BAD_THB"
  ]);
  assert.equal(result.inserted, 0);
});

test("same-key conflicts and stale checkpoints do not overwrite", () => {
  const first = stage([base]);
  const conflict = stage([base, { ...base, title: "Changed" }]);
  assert.deepEqual([conflict.inserted, conflict.rejected.length], [0, 2]);
  const stale = stage([{ ...base, checked_on: "2026-12-17" }], first.records);
  assert.deepEqual([stale.updated, stale.rejected[0].reason], [0, "STALE_OR_CONFLICTING_CHECKPOINT"]);
});

test("retry policy is bounded and requires reconciled effects and quota", () => {
  assert.equal(mayRetry({ httpStatus: 503, retryCount: 0, priorEffectsKnown: true, quotaAvailable: true }), true);
  assert.equal(mayRetry({ httpStatus: 503, retryCount: 2, priorEffectsKnown: true, quotaAvailable: true }), false);
  assert.equal(mayRetry({ httpStatus: 403, retryCount: 0, priorEffectsKnown: true, quotaAvailable: true }), false);
  assert.equal(mayRetry({ httpStatus: 429, retryCount: 0, priorEffectsKnown: false, quotaAvailable: true }), false);
});
