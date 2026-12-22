import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { checkReceiptFreshness, validateTasteReceipt } from "../scripts/check-taste-receipt.mjs";

const repoRootPath = fileURLToPath(new URL("..", import.meta.url));
const receiptUrl = new URL("../docs/taste-receipts/repo-foundry-public-site.json", import.meta.url);
const committedReceipt = JSON.parse(readFileSync(receiptUrl, "utf8"));

test("committed repo-foundry Taste receipt passes schema validation", () => {
  assert.deepEqual(validateTasteReceipt(committedReceipt), []);
  assert.equal(committedReceipt.review.output_revision, committedReceipt.output_revision);
});

test("committed receipt matches live public site files and DESIGN.md digests", () => {
  const result = checkReceiptFreshness(committedReceipt, {
    repoRoot: repoRootPath,
    shippedRevision: committedReceipt.output_revision,
    strictRevision: true
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
});

test("rejects workflow-only release_paths", () => {
  const bad = {
    ...committedReceipt,
    release_paths: [".github/workflows/deploy-pages.yml", ".github/workflows/validate.yml"]
  };
  const errors = validateTasteReceipt(bad);
  assert.ok(errors.some((e) => e.includes("actual public site files")));
});

test("rejects stale release_paths_digest when a public site file changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "rf-stale-"));
  try {
    writeFileSync(join(dir, "DESIGN.md"), "modified design\n");
    writeFileSync(join(dir, "site-config.json"), "{\"changed\":true}\n");
    const staleReceipt = {
      ...committedReceipt,
      release_paths: ["DESIGN.md", "site-config.json"]
    };
    const result = checkReceiptFreshness(staleReceipt, { repoRoot: dir });
    assert.ok(result.errors.some((e) => e.includes("release_paths_digest mismatch")));
    assert.ok(result.errors.some((e) => e.includes("taste_dna_digest mismatch")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("flags stale shippedRevision as warning by default and error with strictRevision", () => {
  const olderShipped = "1111111111111111111111111111111111111111";
  const warnResult = checkReceiptFreshness(committedReceipt, {
    repoRoot: repoRootPath,
    shippedRevision: olderShipped,
    strictRevision: false
  });
  assert.deepEqual(warnResult.errors, []);
  assert.ok(warnResult.warnings.some((w) => w.includes(olderShipped)));

  const strictResult = checkReceiptFreshness(committedReceipt, {
    repoRoot: repoRootPath,
    shippedRevision: olderShipped,
    strictRevision: true
  });
  assert.ok(strictResult.errors.some((e) => e.includes("Stale receipt revision")));
});

test("rejects missing item_id, invalid output_revision, and mismatched review.output_revision", () => {
  const bad = {
    ...committedReceipt,
    item_id: "",
    output_revision: "not-a-sha",
    review: {
      ...committedReceipt.review,
      output_revision: "0000000000000000000000000000000000000000"
    }
  };
  const errors = validateTasteReceipt(bad);
  assert.ok(errors.some((e) => e.includes("item_id")));
  assert.ok(errors.some((e) => e.includes("output_revision")));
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

test("refresh binds committed inputs to HEAD and clears previous review", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rf-refresh-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const run = (command, ...args) => execFileSync(command, args, { cwd: dir, encoding: "utf8" }).trim();
  run("git", "init", "-q");
  mkdirSync(join(dir, "docs/taste-receipts"), { recursive: true });
  const receiptPath = join(dir, "docs/taste-receipts/repo-foundry-public-site.json");
  writeFileSync(receiptPath, JSON.stringify({
    ...committedReceipt,
    release_paths: ["site-config.json"],
    review: { ...committedReceipt.review, status: "REJECT", reviewer: "Fixture reviewer" }
  }));
  writeFileSync(join(dir, "DESIGN.md"), "updated design\n");
  writeFileSync(join(dir, "site-config.json"), "{}\n");
  run("git", "add", "DESIGN.md", "site-config.json");
  run("git", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.com",
    "-c", "commit.gpgsign=false", "commit", "-qm", "Update release inputs");

  run(process.execPath, join(repoRootPath, "scripts/refresh-taste-receipt.mjs"));

  const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
  const head = run("git", "rev-parse", "HEAD");
  assert.equal(receipt.output_revision, head);
  assert.equal(receipt.taste_dna_revision, run("git", "rev-parse", "HEAD:DESIGN.md"));
  assert.equal(receipt.review.output_revision, head);
  assert.equal(receipt.review.status, "pending_independent_review");
  assert.equal(receipt.review.reviewer, null);
  assert.deepEqual(checkReceiptFreshness(receipt, {
    repoRoot: dir, shippedRevision: head, strictRevision: true
  }).errors, []);
});

test("automated content updates keep the receipt fresh, but presentation changes fail", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rf-presentation-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const automatedInputs = [
    "content/public/generated/news-feed-latest.json",
    "content/public/generated/site-data.json"
  ];
  for (const input of [...committedReceipt.release_paths, committedReceipt.taste_dna_source, ...automatedInputs]) {
    const target = join(dir, input);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(repoRootPath, input), target);
  }
  for (const input of automatedInputs) {
    const file = join(dir, input);
    const data = JSON.parse(readFileSync(file, "utf8"));
    const timestampKey = input.endsWith("news-feed-latest.json") ? "generated" : "generatedAt";
    data[timestampKey] = "2026-12-23T12:00:00.000Z";
    writeFileSync(file, JSON.stringify(data));
  }
  assert.deepEqual(checkReceiptFreshness(committedReceipt, { repoRoot: dir }).errors, []);

  for (const input of ["src/templates/public.mjs", "src/assets/tokens.css"]) {
    const file = join(dir, input);
    const original = readFileSync(file);
    writeFileSync(file, Buffer.concat([original, Buffer.from("\n/* presentation edit */\n")]));
    assert.match(checkReceiptFreshness(committedReceipt, { repoRoot: dir }).errors.join("\n"), /release_paths_digest mismatch/);
    writeFileSync(file, original);
  }
});
