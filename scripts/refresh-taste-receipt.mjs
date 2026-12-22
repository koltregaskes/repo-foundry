import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { computeReleasePathsDigest, sha256Hex, validateTasteReceipt } from "./check-taste-receipt.mjs";

const receiptPath = "docs/taste-receipts/repo-foundry-public-site.json";
const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const outputRevision = git("rev-parse", "HEAD");
const inputs = [...new Set([...receipt.release_paths, receipt.taste_dna_source])];

for (const input of inputs) {
  git("cat-file", "-e", `${outputRevision}:${input}`);
}
if (git("diff", "--name-only", outputRevision, "--", ...inputs)) {
  throw new Error("Commit changes to release inputs and Taste DNA before refreshing the receipt.");
}

const { digest, missing } = computeReleasePathsDigest(".", receipt.release_paths);
if (missing.length) {
  throw new Error(`Missing release inputs: ${missing.join(", ")}`);
}

const refreshed = {
  ...receipt,
  output_revision: outputRevision,
  release_paths_digest: digest,
  taste_dna_revision: git("rev-parse", `${outputRevision}:${receipt.taste_dna_source}`),
  taste_dna_digest: sha256Hex(readFileSync(receipt.taste_dna_source)),
  review: {
    status: "pending_independent_review",
    output_revision: outputRevision,
    reviewer: null,
    recorded_at: new Date().toISOString(),
    note: "Independent review is pending."
  }
};
const errors = validateTasteReceipt(refreshed);
if (errors.length) throw new Error(errors.join("\n"));
writeFileSync(receiptPath, JSON.stringify(refreshed, null, 2) + "\n");
console.log(`Refreshed ${receiptPath} for ${outputRevision}. Independent review is pending.`);
