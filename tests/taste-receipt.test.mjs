import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validateTasteReceipt } from "../scripts/check-taste-receipt.mjs";

const receiptUrl = new URL("../docs/taste-receipts/repo-foundry-public-site.json", import.meta.url);
const committedReceipt = JSON.parse(readFileSync(receiptUrl, "utf8"));

test("committed repo-foundry Taste receipt passes schema validation", () => {
  assert.deepEqual(validateTasteReceipt(committedReceipt), []);
  assert.equal(committedReceipt.review.output_revision, committedReceipt.output_revision);
});

test("rejects missing item_id and invalid output_revision", () => {
  const bad = {
    ...committedReceipt,
    item_id: "",
    output_revision: "not-a-sha"
  };
  const errors = validateTasteReceipt(bad);
  assert.ok(errors.some((e) => e.includes("item_id")));
  assert.ok(errors.some((e) => e.includes("output_revision")));
});

test("rejects empty rules_read and empty release_paths", () => {
  const bad = {
    ...committedReceipt,
    rules_read: [],
    release_paths: []
  };
  const errors = validateTasteReceipt(bad);
  assert.ok(errors.some((e) => e.includes("rules_read")));
  assert.ok(errors.some((e) => e.includes("release_paths")));
});

test("rejects mismatched review.output_revision", () => {
  const bad = {
    ...committedReceipt,
    review: {
      ...committedReceipt.review,
      output_revision: "0000000000000000000000000000000000000000"
    }
  };
  const errors = validateTasteReceipt(bad);
  assert.ok(errors.some((e) => e.includes("review.output_revision")));
});

test("rejects ACCEPT status without reviewer", () => {
  const bad = {
    ...committedReceipt,
    review: {
      ...committedReceipt.review,
      status: "ACCEPT",
      reviewer: null
    }
  };
  const errors = validateTasteReceipt(bad);
  assert.ok(errors.some((e) => e.includes("review.reviewer")));
});
EOF