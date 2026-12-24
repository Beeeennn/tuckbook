import type { Tier } from "./domain.ts";
export function getEffectivePlan(plan: Tier, flag?: string): Tier {
  return plan === "free" && flag?.toLowerCase() === "true" ? "plus" : plan;
}
