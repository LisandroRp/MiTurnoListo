import { Card } from "@/components/ui/Card";
import { SummaryRow } from "@/features/booking-flow/components/BookingFlow/shared/bookingFlowPrimitives";
import { BookingDraft } from "@/features/booking-flow/types";
import { formatLongDate } from "@/features/booking-flow/utils/booking";
import { Messages } from "@/features/scheduling/i18n/messages";
import { formatCancellationPolicy } from "@/features/scheduling/service-cancellation-policy";
import { Service, ServiceAddon } from "@/features/scheduling/types";
import { formatCurrency } from "@/features/scheduling/utils/format";

export function SummaryStep({
  messages,
  locale,
  service,
  employeeName,
  draft,
  selectedAddons,
  total
}: {
  messages: Messages;
  locale: string;
  service: Service;
  employeeName: string;
  draft: BookingDraft;
  selectedAddons: ServiceAddon[];
  total: number;
}) {
  return (
    <div className="grid gap-4">
      <Card className="bg-brand-soft">
        <h2 className="text-xl font-bold text-primary">{messages.bookingFlow.summaryTitle}</h2>
        <p className="mt-2 text-sm leading-6 text-muted">{messages.bookingFlow.summaryHint}</p>
      </Card>
      <Card className="grid gap-4">
        <SummaryRow label={messages.bookingFlow.summary.service} value={service.name} />
        <SummaryRow label={messages.bookingFlow.summary.employee} value={employeeName} />
        <SummaryRow
          label={messages.bookingFlow.summary.date}
          value={draft.selectedSlot ? formatLongDate(draft.selectedSlot.date, locale) : "-"}
        />
        <SummaryRow
          label={draft.selectedSlot?.localTime ? messages.services.businessTime : messages.bookingFlow.summary.time}
          value={draft.selectedSlot ? `${draft.selectedSlot.startTime} - ${draft.selectedSlot.endTime}` : "-"}
        />
        {draft.selectedSlot?.localTime && <SummaryRow label={messages.services.localTime} value={draft.selectedSlot.localTime} />}
        {!service.hidePricePublicly ? <SummaryRow label={messages.bookingFlow.basePrice} value={formatCurrency(service.price)} /> : null}
        {selectedAddons.length > 0 ? (
          selectedAddons.map((addon) => (
            <SummaryRow key={addon.id} label={addon.name} value={service.hidePricePublicly ? "-" : `+ ${formatCurrency(addon.price)}`} />
          ))
        ) : (
          <SummaryRow label={messages.bookingFlow.summary.addons} value="-" />
        )}
        <SummaryRow
          label={messages.bookingFlow.summary.payment}
          value={draft.paymentOption ? messages.bookingFlow.paymentOptions[draft.paymentOption] : "-"}
        />
        <SummaryRow label={messages.bookingFlow.summary.customer} value={draft.customer.fullName || "-"} />
        {service.customFields.filter((field) => field.label.trim()).map((field) => (
          <SummaryRow
            key={field.id}
            label={field.label}
            value={draft.customFieldResponses[field.id]?.trim() || "-"}
          />
        ))}
        {service.capacity > 1 ? (
          <SummaryRow label={messages.bookingFlow.summary.attendees} value={String(draft.partySize)} />
        ) : null}
        {service.deposit > 0 ? (
          <SummaryRow label={messages.bookingFlow.summary.deposit} value={formatCurrency(service.deposit * draft.partySize)} />
        ) : null}
        {!service.hidePricePublicly ? <SummaryRow label={messages.bookingFlow.summary.total} value={formatCurrency(total)} /> : null}
      </Card>
      <Card className="border-brand bg-brand-soft">
        <p className="text-sm font-semibold text-primary">
          {formatCancellationPolicy(service.cancellationLeadMinutes, messages)}
        </p>
      </Card>
    </div>
  );
}
