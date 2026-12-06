// Shared by static templates and browser-rendered cards. No build date is evidence.
const londonDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London",
});

export function repositoryClaims(repo, now = new Date()) {
  const valid = value => typeof value === "string" && Number.isFinite(Date.parse(value)) &&
    Date.parse(value) <= new Date(now).getTime() + 300000;
  const checkedAt = repo.metadataCheckedAt;
  const age = new Date(now) - new Date(checkedAt);
  const stale = age > 7 * 86400000;
  let status = "";
  if (repo.archived === true) {
    status = "Archived repository. Historical reference.";
  } else if (repo.archived === false && valid(checkedAt)) {
    if (stale) status = "Archive status may be stale. Recheck upstream.";
    else if (valid(repo.pushedAt) && new Date(now) - new Date(repo.pushedAt) > 180 * 86400000) {
      status = "Inactive snapshot. No recorded push in the past 180 days.";
    } else status = "Upstream archive flag was clear when checked.";
  }

  const checks = [];
  if (valid(repo.refreshedAt)) checks.push(`Identity and stars checked: ${londonDate.format(new Date(repo.refreshedAt))}.`);
  if (valid(checkedAt)) checks.push(`Metadata checked: ${londonDate.format(new Date(checkedAt))}${stale ? " (stale snapshot)" : ""}.`);

  return {
    status,
    checked: checks.join(" "),
    editorial: valid(repo.editorialReviewedAt) ? `Review date: ${londonDate.format(new Date(repo.editorialReviewedAt))}.` : "",
    activity: valid(repo.pushedAt) ? `Last upstream push: ${londonDate.format(new Date(repo.pushedAt))}.` : "",
    licence: repo.licenseSpdx && !["NOASSERTION", "NONE", "UNVERIFIED"].includes(repo.licenseSpdx.toUpperCase())
      ? `Reported licence: ${repo.licenseSpdx}${stale && valid(checkedAt) ? " (stale snapshot)" : ""}. Check repository and component terms before reuse.`
      : "",
  };
}
