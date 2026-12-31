export const freePlanLimits = {
  monthlyAppointments: 15,
  activeEmployees: 1,
  visibleServices: 2
} as const;

export function getFreePlanIncludedIds<T extends { id: string; name: string }>(items: readonly T[], limit: number) {
  return new Set(
    [...items]
      .sort((left, right) => left.name.localeCompare(right.name, "es") || left.id.localeCompare(right.id))
      .slice(0, limit)
      .map((item) => item.id)
  );
}

export function canUseFreePlanSlot<T extends { id: string; name: string }>(items: readonly T[], candidateId: string, limit: number) {
  return items.length < limit || getFreePlanIncludedIds(items, limit).has(candidateId);
}

export function isFreePlan(subscriptionTier: string) {
  return subscriptionTier === "free";
}

export function hasReachedFreeMonthlyAppointmentLimit(usage: number) {
  return usage >= freePlanLimits.monthlyAppointments;
}

export function getMonthlyAppointmentUsage(
  appointments: { source?: string; appointmentStatus?: string; date: string; status?: string }[],
  referenceDate = new Date(),
  timeZone?: string
) {
  const parts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone }).formatToParts(referenceDate);
  const month = `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}`;
  return appointments.filter((appointment) =>
    appointment.source === "public" &&
    appointment.appointmentStatus !== "cancelled" &&
    appointment.appointmentStatus !== "rescheduled" &&
    appointment.status !== "cancelled" &&
    appointment.date.slice(0, 7) === month
  ).length;
}

export function getPlanLimitMessage(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const candidate = error as { message?: unknown; cause?: unknown };
  if (typeof candidate.message === "string" && candidate.message.startsWith("PLAN_LIMIT:")) {
    return candidate.message.slice("PLAN_LIMIT:".length);
  }
  return candidate.cause && candidate.cause !== error ? getPlanLimitMessage(candidate.cause) : null;
}


export type VisibleResource = "employees" | "services";

export function getVisibleResourceLimit(tier: string, resource: VisibleResource): number | null {
  if (tier === "free") return resource === "employees" ? 1 : 2;
  if (tier === "pro") return resource === "employees" ? 3 : 10;
  return null;
}

export function hasVisibleResourceSlot(
  items: readonly { id: string; isVisible: boolean; isArchived: boolean }[],
  tier: string,
  resource: VisibleResource,
  candidateId?: string
) {
  const limit = getVisibleResourceLimit(tier, resource);
  const visible = items.filter((item) => item.isVisible && !item.isArchived);
  return limit === null || visible.some((item) => item.id === candidateId) || visible.length < limit;
}

export function getPlanIncludedIds<T extends { id: string; name: string }>(
  items: readonly T[],
  tier: string,
  resource: VisibleResource
) {
  const limit = getVisibleResourceLimit(tier, resource);
  return limit === null ? null : getFreePlanIncludedIds(items, limit);
}
