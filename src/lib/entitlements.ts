import { appName, plusName } from "../../mobile/shared/brand.ts";
import type { EventData, Tier, User } from "../domain.ts";
import type { Sheet } from "../design.ts";

export const eventPlans = {
  free: { name: "Free", price: "£0", photos: 30, uploaders: 6, years: 2 },
  trip: {
    name: "Trip Pass",
    price: "£1.99",
    photos: 150,
    uploaders: 12,
    years: 5,
  },
  event: {
    name: "Big Event Pass",
    price: "£10.00",
    photos: 500,
    uploaders: null,
    years: 10,
  },
  plus: {
    name: plusName,
    price: "£18.00/year",
    photos: 500,
    uploaders: null,
    years: 10,
  },
} as const;
export type EventTier = keyof typeof eventPlans;
export const tripUpgradePrice = "£8.01";
export const freeSlots = 2;
export const preBeta = import.meta.env?.VITE_PRE_BETA?.toLowerCase() === "true";
export const watermarkNote = `Includes photos from a Free event. Your export will have a small ${appName} watermark.`;

type Subscriber = Pick<
  User,
  | "subscriptionTier"
  | "plusPeriodEnd"
  | "monthlyUpgradeMonth"
  | "monthlyUpgradesUsed"
>;
type Source = Pick<EventData, "planTier">;

export function activePlus(user: Subscriber, now = Date.now()) {
  return (
    user.subscriptionTier === "plus" &&
    !!user.plusPeriodEnd &&
    Date.parse(user.plusPeriodEnd) > now
  );
}
export function canExportWatermarkFree(
  user: Subscriber,
  selectedPhotosEvents: readonly Source[],
  beta = preBeta,
  now = Date.now(),
) {
  return (
    beta ||
    activePlus(user, now) ||
    (selectedPhotosEvents.length > 0 &&
      selectedPhotosEvents.every(
        (e) =>
          e.planTier === "trip" ||
          e.planTier === "event" ||
          e.planTier === "plus",
      ))
  );
}
export function canUseBulkZip(
  event: Source,
  user: Subscriber,
  beta = preBeta,
  now = Date.now(),
) {
  return (
    beta ||
    activePlus(user, now) ||
    event.planTier === "event" ||
    event.planTier === "plus"
  );
}
export const canCreatePrivateSnapshot = canUseBulkZip;

// Preview access never spends or creates a real monthly upgrade.
export function canUseMonthlyPlusUpgrade(user: Subscriber, now = Date.now()) {
  return (
    activePlus(user, now) &&
    (user.monthlyUpgradeMonth !== new Date(now).toISOString().slice(0, 7) ||
      (user.monthlyUpgradesUsed ?? 0) < 1)
  );
}
export function cloudPlan(user: User, now: number) {
  return {
    tier:
      preBeta || activePlus(user, now) ? ("plus" as const) : ("free" as const),
    month: new Date(now).toISOString().slice(0, 7),
    freeRemaining: Math.max(0, freeSlots - (user.activeFreeEvents ?? 0)),
    proRemaining: 0,
  };
}

// Only placed, included photos affect the export. Text, empty frames and unused
// events in the source picker do not grant or remove an entitlement.
export function selectedPhotoEvents(
  pages: readonly Sheet[],
  events: readonly EventData[],
) {
  const byId = new Map(events.map((e) => [e.id, e]));
  const used = new Set<EventData>();
  for (const page of pages)
    for (const item of page.items) {
      const source = byId.get(item.source ?? page.event);
      if (
        source &&
        item.photos?.some(
          (id) =>
            id &&
            source.book.order.includes(id) &&
            !source.book.excluded.includes(id) &&
            source.photos.some((p) => p.id === id),
        )
      )
        used.add(source);
    }
  return [...used];
}

export function getEffectivePlan(plan: Tier, flag?: string): Tier {
  return plan === "free" && flag?.toLowerCase() === "true" ? "plus" : plan;
}
