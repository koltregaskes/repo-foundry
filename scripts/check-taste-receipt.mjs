import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HEX_40 = /^[0-9a-f]{40}$/i;
const ALLOWED_REVIEW_STATUSES = new Set([
  "pending_independent_review",
  "ACCEPT",
  "REJECT"
]);

export function validateTasteReceipt(receipt) {
  const errors = [];

  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    return ["Receipt must be a JSON object."];
  }

  if (typeof receipt.item_id !== "string" || receipt.item_id.trim().length < 3) {
    errors.push("item_id must be a non-empty stable string identifier.");
  }

  if (typeof receipt.output_revision !== "string" || !HEX_40.test(receipt.output_revision)) {
    errors.push("output_revision must be a 40-character hexadecimal git commit SHA.");
  }

  if (!Array.isArray(receipt.release_paths) || receipt.release_paths.length === 0) {
    errors.push("release_paths must be a non-empty array of repository paths.");
  } else {
    for (const entry of receipt.release_paths) {
      if (typeof entry !== "string" || entry.trim().length === 0) {
        errors.push("Each entry in release_paths must be a non-empty string.");
      }
    }
  }

  if (typeof receipt.taste_dna_source !== "string" || receipt.taste_dna_source.trim().length === 0) {
    errors.push("taste_dna_source must be a non-empty string.");
  }

  if (typeof receipt.taste_dna_revision !== "string" || !HEX_40.test(receipt.taste_dna_revision)) {
    errors.push("taste_dna_revision must be a 40-character hexadecimal git blob or commit SHA.");
  }

  if (!Array.isArray(receipt.rules_read) || receipt.rules_read.length === 0) {
    errors.push("rules_read must be a non-empty array describing the rules actually read.");
  } else {
    for (const rule of receipt.rules_read) {
      if (typeof rule !== "string" || rule.trim().length === 0) {
        errors.push("Each entry in rules_read must be a non-empty string.");
      }
    }
  }

  if (!receipt.review || typeof receipt.review !== "object" || Array.isArray(receipt.review)) {
    errors.push("review must be an object recording review status and matching output_revision.");
  } else {
    if (!ALLOWED_REVIEW_STATUSES.has(receipt.review.status)) {
      errors.push("review.status must be one of pending_independent_review, ACCEPT, or REJECT.");
    }
    if (receipt.review.output_revision !== receipt.output_revision) {
      errors.push("review.output_revision must match receipt.output_revision exactly.");
    }
    if (receipt.review.status === "ACCEPT") {
      if (typeof receipt.review.reviewer !== "string" || receipt.review.reviewer.trim().length === 0) {
        errors.push("review.reviewer must be populated when review.status is ACCEPT.");
      }
    }
  }

  return errors;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const target = process.argv[2] || "docs/taste-receipts/repo-foundry-public-site.json";
  const raw = readFileSync(resolve(target), "utf8");
  const parsed = JSON.parse(raw);
  const errors = validateTasteReceipt(parsed);
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`FAIL: ${error}`);
    }
    process.exit(1);
  }
  console.log(`PASS: ${parsed.item_id} @ ${parsed.output_revision} (${parsed.review.status})`);
}
