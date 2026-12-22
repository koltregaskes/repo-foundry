# Taste Lab Quality Receipts

This directory stores the machine-readable Quality receipt for the `repo-foundry` public site (`website:repo-foundry:public-site`).

## How Taste Lab matches a receipt to a released revision

1. Look up the receipt by `item_id` (`website:repo-foundry:public-site`) and `repo` (`koltregaskes/repo-foundry`).
2. Verify `review.output_revision === output_revision` so the recorded review applies to the exact same revision.
3. Verify the released content against the committed digest:
   - Compute SHA-256 of each file listed in `release_paths` (sorted ascending by POSIX path).
   - Join lines as `<sha256>  <relative_path>\n` and hash that UTF-8 manifest with SHA-256.
   - Compare against `release_paths_digest` (and compare `DESIGN.md` SHA-256 against `taste_dna_digest`).
4. Run the ship check directly:
   ```sh
   node scripts/check-taste-receipt.mjs --check-repo --repo-root . --shipped-revision "$(git rev-parse HEAD)"
   ```
   Pass `--strict-revision` when you also want a non-zero exit code if `--shipped-revision` differs from `output_revision`.

## What happens on a stale receipt

- `.github/workflows/validate.yml` and `.github/workflows/deploy-pages.yml` run `node scripts/check-taste-receipt.mjs --check-repo --repo-root . --shipped-revision "${{ github.sha }}"`.
- If any file in `release_paths` or `DESIGN.md` changes without updating the receipt digest, the check exits non-zero and fails the build/deploy.
- If the shipped git SHA differs from `output_revision` while the site content digest still matches, the check emits a visible `::warning::` annotation so Taste Lab and reviewers can see the revision gap immediately.

## Honest review status

`review.status` stays `pending_independent_review` until an independent reviewer signs off on the exact `output_revision` and updates `review.status` to `ACCEPT` with `review.reviewer` populated. Automated validation never counts as an independent `ACCEPT`.

## Refresh after a release change

Commit the release inputs first. Reread the Taste DNA and update `rules_read` if its
rules changed. Run `npm run refresh:taste-receipt` and commit the receipt in a
follow-up commit. The command records the input commit and the Taste DNA blob,
recomputes both digests and clears prior independent review. A later checkout can
have a different SHA while carrying identical release inputs.

The manifest covers the code, copy and assets that determine how the Pages site
looks and reads. Update `release_paths` when those inputs change. Generated
repository metadata and routed news are checked by the public input checks and
can publish independently of the Taste receipt. The receipt identifies the
reviewed presentation revision through its digest. Automated data can change
the published content between presentation revisions.
