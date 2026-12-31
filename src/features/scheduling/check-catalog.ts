import { getAvailablePaymentOptions, getAvailableSlotsForEmployees, toDateKey } from "@/features/booking-flow/utils/booking";
import { getPublicBookingPayload } from "@/lib/networking/endpoints/public-booking";
import { getPublicServicesPayload } from "@/lib/networking/endpoints/public-services";
import { businessClock } from "@/lib/networking/utils/date-time";

export type EmptyCatalogReason = "noStaff" | "hiddenStaff" | "noPublicServices" | "noAssignments" | "checkFailed";
export type CatalogCheck = "checking" | "ready" | EmptyCatalogReason | "noPayment" | "noFutureSlots";

export async function checkCatalog(business: string): Promise<CatalogCheck> {
  try {
    const catalog = await getPublicServicesPayload(business);
    if (!catalog.services.length) return "noPublicServices";
    let failure: CatalogCheck = "noPayment";
    for (const item of catalog.services) {
      const data = await getPublicBookingPayload(item.id, business);
      if (!getAvailablePaymentOptions(data.service, data.paymentSettings).length) continue;
      const now = businessClock(data.timeZone);
      const end = new Date(now);
      end.setDate(end.getDate() + 60);
      const until = toDateKey(end);
      failure = "noFutureSlots";
      for (const month = new Date(now.getFullYear(), now.getMonth(), 1, 12); month < end; month.setMonth(month.getMonth() + 1)) {
        if (data.fullMonths.includes(toDateKey(month).slice(0, 7))) continue;
        const slots = getAvailableSlotsForEmployees(data.service, data.employees, data.appointments, month, 1, now, data.businessDayBlocks);
        if (slots.some((slot) => slot.date < until)) return "ready";
      }
    }
    return failure;
  } catch {
    return "checkFailed";
  }
}
