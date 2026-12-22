import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HEX_40 = /^[0-9a-f]{40}$/i;
const HEX_64 = /^[0-9a-f]{64}$/i;
const ALLOWED_REVIEW_STATUSES = new Set([
  "pending_independent_review",
  "ACCEPT",
  "REJECT"
]);

export function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

export function computeReleasePathsDigest(repoRoot, releasePaths) {
  const sorted = [...releasePaths].sort();
  const lines = [];
  const missing = [];

  for (const relPath of sorted) {
    const fullPath = resolve(repoRoot, relPath);
    if (!existsSync(fullPath)) {
      missing.push(relPath);
      continue;
    }
    const digest = sha256Hex(readFileSync(fullPath));
    lines.push(`${digest}  ${relPath}\n`);
  }

  return {
    digest: sha256Hex(Buffer.from(lines.join(""), "utf8")),
    missing
  };
}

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
    const hasSiteFile = receipt.release_paths.some((p) => typeof p === "string" && !p.startsWith(".github/"));
    if (!hasSiteFile) {
      errors.push("release_paths must include actual public site files, not only workflow files.");
    }
  }

  if (typeof receipt.release_paths_digest !== "string" || !HEX_64.test(receipt.release_paths_digest)) {
    errors.push("release_paths_digest must be a 64-character hexadecimal SHA-256 digest.");
  }

  if (typeof receipt.taste_dna_source !== "string" || receipt.taste_dna_source.trim().length === 0) {
    errors.push("taste_dna_source must be a non-empty string.");
  }

  if (typeof receipt.taste_dna_revision !== "string" || !HEX_40.test(receipt.taste_dna_revision)) {
    errors.push("taste_dna_revision must be a 40-character hexadecimal git blob or commit SHA.");
  }

  if (typeof receipt.taste_dna_digest !== "string" || !HEX_64.test(receipt.taste_dna_digest)) {
    errors.push("taste_dna_digest must be a 64-character hexadecimal SHA-256 digest.");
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

export function checkReceiptFreshness(receipt, options = {}) {
  const repoRoot = options.repoRoot || ".";
  const shippedRevision = options.shippedRevision || null;
  const strictRevision = Boolean(options.strictRevision);
  const errors = validateTasteReceipt(receipt);
  const warnings = [];

  if (errors.length > 0) {
    return { errors, warnings, computedReleaseDigest: null, computedTasteDigest: null };
  }

  const { digest: computedReleaseDigest, missing } = computeReleasePathsDigest(
    repoRoot,
    receipt.release_paths
  );
  if (missing.length > 0) {
    errors.push(`Missing release_paths files on disk: ${missing.join(", ")}`);
  } else if (computedReleaseDigest !== receipt.release_paths_digest) {
    errors.push(
      `Stale receipt: release_paths_digest mismatch (receipt=${receipt.release_paths_digest}, actual=${computedReleaseDigest}).`
    );
  }

  const tastePath = resolve(repoRoot, receipt.taste_dna_source);
  let computedTasteDigest = null;
  if (!existsSync(tastePath)) {
    errors.push(`Missing taste_dna_source file on disk: ${receipt.taste_dna_source}`);
  } else {
    computedTasteDigest = sha256Hex(readFileSync(tastePath));
    if (computedTasteDigest !== receipt.taste_dna_digest) {
      errors.push(
        `Stale Taste DNA read: taste_dna_digest mismatch for ${receipt.taste_dna_source} (receipt=${receipt.taste_dna_digest}, actual=${computedTasteDigest}).`
      );
    }
  }

  if (shippedRevision && shippedRevision !== receipt.output_revision) {
    const message = `Shipped revision (${shippedRevision}) differs from receipt output_revision (${receipt.output_revision}).`;
    if (strictRevision) {
      errors.push(`Stale receipt revision: ${message}`);
    } else {
      warnings.push(message);
    }
  }

  return { errors, warnings, computedReleaseDigest, computedTasteDigest };
}

function parseArgs(argv) {
  const opts = {
    receiptPath: "docs/taste-receipts/repo-foundry-public-site.json",
    checkRepo: false,
    repoRoot: ".",
    shippedRevision: process.env.GITHUB_SHA || null,
    strictRevision: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--check-repo") {
      opts.checkRepo = true;
    } else if (arg === "--strict-revision") {
      opts.strictRevision = true;
    } else if (arg === "--repo-root" && argv[i + 1]) {
      opts.repoRoot = argv[i + 1];
      i += 1;
    } else if (arg === "--shipped-revision" && argv[i + 1]) {
      opts.shippedRevision = argv[i + 1];
      i += 1;
    } else if (!arg.startsWith("--")) {
      opts.receiptPath = arg;
    }
  }

  return opts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const raw = readFileSync(resolve(opts.receiptPath), "utf8");
  const parsed = JSON.parse(raw);

  if (opts.checkRepo) {
    const result = checkReceiptFreshness(parsed, {
      repoRoot: opts.repoRoot,
      shippedRevision: opts.shippedRevision,
      strictRevision: opts.strictRevision
    });
    for (const warning of result.warnings) {
      console.warn(`::warning::${warning}`);
    }
    if (result.errors.length > 0) {
      for (const error of result.errors) {
        console.error(`FAIL: ${error}`);
      }
      process.exit(1);
    }
    if (parsed.review.status === "pending_independent_review") {
      console.log(`::notice::Receipt ${parsed.item_id} content matches digest but review.status is pending_independent_review.`);
    }
    console.log(
      `PASS: ${parsed.item_id} content digest matches (${parsed.release_paths_digest}) [${parsed.review.status}]`
    );
  } else {
    const errors = validateTasteReceipt(parsed);
    if (errors.length > 0) {
      for (const error of errors) {
        console.error(`FAIL: ${error}`);
      }
      process.exit(1);
    }
    console.log(`PASS: ${parsed.item_id} @ ${parsed.output_revision} (${parsed.review.status})`);
  }
}
