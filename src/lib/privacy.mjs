// Fixed, reviewed disclosure list. New build output cannot authorise itself.
export const PRIVACY_UPDATED = '2026-12-06';
const goatCounterCode = process.env.GOATCOUNTER_SITE_CODE?.trim() || "";
if (goatCounterCode && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(goatCounterCode)) {
  throw new Error("GOATCOUNTER_SITE_CODE must be a GoatCounter site code.");
}
export const GOATCOUNTER_SCRIPT_URL = "https://gc.zgo.at/count.js";
export const goatCounterHost = goatCounterCode ? `${goatCounterCode}.goatcounter.com` : "";
export const goatCounterEndpoint = goatCounterHost ? `https://${goatCounterHost}/count` : "";
export const NAVIGATION_HOSTS = [
  "www.digg.com",
  "huggingface.co",
  "arstechnica.com",
  "axylusion.com",
  "docs.github.com",
  "elusionworks.com",
  "ghostinthemodels.com",
  "github.com",
  "ico.org.uk",
  "koltregaskes.com",
  "koltregaskesphotography.com",
  "policies.google.com",
  "schema.org",
  "theairesourcehub.com",
  "x.com",
  "www.w3.org",
  "www.goatcounter.com"
];
