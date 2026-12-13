// Controlled vocabularies, so search and matching work on exact values.
export const FUNCTIONS = [
  "Product", "Founder's Office", "Growth", "Sales", "Marketing", "Strategy", "Ops", "Finance", "VC", "Consulting",
] as const;

export const FORMATS = [
  ["behavioural", "Behavioural"],
  ["case", "Case"],
  ["guesstimate", "Guesstimate"],
  ["product_sense", "Product sense"],
  ["sales_roleplay", "Sales role-play"],
  ["resume_deep_dive", "Resume deep-dive"],
  ["hr", "HR / fit"],
] as const;

export const LEVELS = [
  ["ug_intern", "UG internships"],
  ["pgp", "PGP placements"],
  ["ascend_senior", "Ascend (5+ yrs)"],
] as const;

export const KINDS = [
  ["faculty", "Faculty"], ["coach", "Career coach"], ["staff", "Placement staff"], ["alumni", "Alumni"],
  ["peer", "Peer / senior student"], ["founder", "Founder"], ["cxo", "CXO"], ["expert", "Industry expert"],
  ["vendor", "Vendor / agency"],
] as const;

export const STATUSES = [
  ["invited", "Invited"], ["pending_approval", "Pending approval"], ["profile_complete", "Profile complete"],
  ["active", "Active"], ["paused", "Paused"], ["offboarded", "Offboarded"],
] as const;

export const label = (pairs: readonly (readonly [string, string])[], v: string) =>
  pairs.find(([k]) => k === v)?.[1] ?? v;
