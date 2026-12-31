import {
  Appointment,
  AppointmentLifecycleStatus,
  AppointmentPaymentStatus,
  AppointmentSource,
  AppointmentStatus,
  BusinessPaymentSettings,
  BusinessDayBlock,
  DashboardMetric,
  Employee,
  AppointmentCustomFieldResponse,
  PaymentMethod,
  Profile,
  ReferralSummary,
  Service,
  ServiceAddon,
  ServiceCustomField,
  ServiceSchedule,
  ThemeId,
  TimeRange
} from "@/features/scheduling/types";
import { formatCurrency } from "@/features/scheduling/utils/format";
import { buildStatisticsRevenue } from "@/features/scheduling/utils/statistics-revenue";
import { normalizeStoredImageUrl } from "@/lib/networking/utils/assets";
import { formatDateForTimeZone, formatTimeForTimeZone, formatTodayForTimeZone } from "@/lib/networking/utils/date-time";
import { getEffectiveSubscriptionTier } from "@/lib/referral-rules";

type DayKey = keyof ServiceSchedule;

type AvailabilityRow = {
  id: string;
  employee_id?: string;
  service_id?: string;
  weekday: number;
  start_time: string;
  end_time: string;
};

type EmployeeRow = {
  id: string;
  name: string;
  role: string;
  description: string;
  image_url: string | null;
  color_token: string;
  is_public: boolean;
  is_active: boolean;
};

type ServiceRow = {
  id: string;
  public_slug: string | null;
  name: string;
  description: string;
  price_amount: number;
  deposit_amount: number;
  duration_minutes: number;
  capacity: number;
  reservation_lead_minutes: number;
  cancellation_lead_minutes: number;
  payment_mode: PaymentMethod;
  is_public: boolean;
  is_active: boolean;
  inherit_employee_hours?: boolean;
  hide_price_publicly?: boolean;
  custom_fields?: unknown;
};

type ServiceEmployeeRow = {
  service_id: string;
  employee_id: string;
};

type ServiceAddonRow = {
  id: string;
  service_id: string;
  name: string;
  price_amount: number;
  is_active: boolean;
  sort_order: number;
};

type AppointmentRow = {
  id: string;
  service_id: string;
  employee_id: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  appointment_status: string | null;
  payment_status: string | null;
  source: string | null;
  total_amount: number;
  payment_note?: string | null;
  created_at?: string;
  payment_confirmed_at?: string | null;
  selected_payment_method: Exclude<PaymentMethod, "mixed"> | null;
  refunded_at: string | null;
  party_size: number;
  customer_name_snapshot: string;
  customer_email_snapshot: string | null;
  customer_phone_snapshot: string | null;
  custom_field_responses?: unknown;
};

type UserProfileRow = {
  first_name: string;
  last_name: string;
  avatar_url: string | null;
};

type BusinessRow = {
  name: string;
  public_slug: string | null;
  address: string | null;
  public_description: string | null;
  public_logo_url: string | null;
  public_opening_hours: string | null;
  subscription_tier: Profile["subscriptionTier"];
  timezone: string;
};

type PaymentSettingsRow = {
  allow_mercadopago: boolean;
  mercadopago_public_key: string | null;
  transfer_account_holder: string | null;
  transfer_cbu: string | null;
  transfer_alias: string | null;
  transfer_receipt_whatsapp: string | null;
};

type BusinessDayBlockRow = {
  start_time?: string | null;
  end_time?: string | null;
  id: string;
  starts_on: string;
  ends_on: string;
  reason: string | null;
  employee_id: string | null;
};

const dayKeys: readonly DayKey[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday"
];

const weekdayToDayKey: Record<number, DayKey> = {
  0: "sunday",
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
  6: "saturday"
};

export const themeOptions: ThemeId[] = ["coral", "blue", "sage"];

export function createEmptySchedule(): ServiceSchedule {
  return {
    monday: [],
    tuesday: [],
    wednesday: [],
    thursday: [],
    friday: [],
    saturday: [],
    sunday: []
  };
}

export function mapEmployees(employeeRows: EmployeeRow[], availabilityRows: AvailabilityRow[]): Employee[] {
  return employeeRows.map((employee) => ({
    id: employee.id,
    name: employee.name,
    role: employee.role,
    description: employee.description,
    imageUrl: normalizeStoredImageUrl(employee.image_url),
    color: employee.color_token,
    initials: getInitials(employee.name),
    isVisible: employee.is_public,
    isArchived: !employee.is_active,
    schedule: buildSchedule(
      availabilityRows.filter((row) => row.employee_id === employee.id)
    )
  }));
}

export function mapServices(
  serviceRows: ServiceRow[],
  serviceEmployeeRows: ServiceEmployeeRow[],
  availabilityRows: AvailabilityRow[],
  addonRows: ServiceAddonRow[] = [],
  specialAvailability: import("@/features/scheduling/types").SpecialAvailability[] = []
): Service[] {
  return serviceRows.map((service) => ({
    id: service.id,
    publicSlug: service.public_slug ?? "",
    name: service.name,
    description: service.description,
    specialAvailability: specialAvailability.filter((opening) => opening.serviceId === service.id),
    price: service.price_amount,
    inheritEmployeeHours: service.inherit_employee_hours === true,
    hidePricePublicly: service.hide_price_publicly === true,
    capacity: service.capacity,
    deposit: service.deposit_amount,
    durationMinutes: service.duration_minutes,
    paymentMethod: service.payment_mode,
    isVisible: service.is_public,
    isArchived: !service.is_active,
    reservationLeadMinutes: service.reservation_lead_minutes,
    cancellationLeadMinutes: service.cancellation_lead_minutes,
    schedule: buildSchedule(
      availabilityRows.filter((row) => row.service_id === service.id)
    ),
    employeeIds: serviceEmployeeRows
      .filter((row) => row.service_id === service.id)
      .map((row) => row.employee_id),
    addons: mapServiceAddons(addonRows.filter((row) => row.service_id === service.id)),
    customFields: normalizeServiceCustomFields(service.custom_fields)
  }));
}

function mapServiceAddons(rows: ServiceAddonRow[]): ServiceAddon[] {
  return rows
    .map((row) => ({
      id: row.id,
      isActive: row.is_active,
      name: row.name,
      price: row.price_amount,
      sortOrder: row.sort_order
    }))
    .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name));
}

export function mapAppointments(appointmentRows: AppointmentRow[], timeZone: string): Appointment[] {
  return appointmentRows
    .map((appointment) => ({
      id: appointment.id,
      customerName: appointment.customer_name_snapshot,
      customerEmail: appointment.customer_email_snapshot ?? "",
      customerPhone: appointment.customer_phone_snapshot ?? "",
      customFieldResponses: normalizeAppointmentCustomFieldResponses(appointment.custom_field_responses),
      serviceId: appointment.service_id,
      employeeId: appointment.employee_id,
      date: formatDateForTimeZone(appointment.starts_at, timeZone),
      startTime: formatTimeForTimeZone(appointment.starts_at, timeZone),
      endTime: formatTimeForTimeZone(appointment.ends_at, timeZone),
      status: appointment.status,
      appointmentStatus: normalizeAppointmentLifecycleStatus(appointment.appointment_status, appointment.status),
      paymentStatus: normalizeAppointmentPaymentStatus(appointment.payment_status, appointment.status, appointment.refunded_at),
      source: normalizeAppointmentSource(appointment.source),
      revenue: appointment.total_amount,
      paymentNote: appointment.payment_note ?? "",
      createdAt: appointment.created_at,
      paymentConfirmedAt: appointment.payment_confirmed_at ?? undefined,
      paymentMethod: appointment.selected_payment_method ?? "cash",
      partySize: appointment.party_size
    }))
    .sort((left, right) => {
      const leftKey = `${left.date}T${left.startTime}`;
      const rightKey = `${right.date}T${right.startTime}`;
      return leftKey.localeCompare(rightKey);
    });
}

function normalizeServiceCustomFields(value: unknown): ServiceCustomField[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return null;
      }

      const field = item as Record<string, unknown>;
      const label = typeof field.label === "string" ? field.label.trim() : "";

      if (!label) {
        return null;
      }

      return {
        id: typeof field.id === "string" && field.id.trim() ? field.id : `custom-field-${index}`,
        isRequired: field.isRequired === true,
        label,
        sortOrder: typeof field.sortOrder === "number" && Number.isFinite(field.sortOrder) ? field.sortOrder : index
      } satisfies ServiceCustomField;
    })
    .filter((field): field is ServiceCustomField => field !== null)
    .sort((left, right) => left.sortOrder - right.sortOrder || left.label.localeCompare(right.label))
    .slice(0, 3);
}

function normalizeAppointmentCustomFieldResponses(value: unknown): AppointmentCustomFieldResponse[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item, index) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return null;
      }

      const field = item as Record<string, unknown>;
      const label = typeof field.label === "string" ? field.label.trim() : "";

      if (!label) {
        return null;
      }

      return {
        id: typeof field.id === "string" && field.id.trim() ? field.id : `custom-field-response-${index}`,
        isRequired: field.isRequired === true,
        label,
        sortOrder: typeof field.sortOrder === "number" && Number.isFinite(field.sortOrder) ? field.sortOrder : index,
        value: typeof field.value === "string" ? field.value.trim() : ""
      } satisfies AppointmentCustomFieldResponse;
    })
    .filter((field): field is AppointmentCustomFieldResponse => field !== null)
    .sort((left, right) => left.sortOrder - right.sortOrder || left.label.localeCompare(right.label))
    .slice(0, 3);
}

function normalizeAppointmentLifecycleStatus(
  appointmentStatus: string | null,
  legacyStatus: AppointmentStatus
): AppointmentLifecycleStatus {
  if (
    appointmentStatus === "scheduled" ||
    appointmentStatus === "cancelled" ||
    appointmentStatus === "rescheduled" ||
    appointmentStatus === "no_show" ||
    appointmentStatus === "completed"
  ) {
    return appointmentStatus;
  }

  return legacyStatus === "cancelled" ? "cancelled" : "scheduled";
}

function normalizeAppointmentPaymentStatus(
  paymentStatus: string | null,
  legacyStatus: AppointmentStatus,
  refundedAt: string | null
): AppointmentPaymentStatus {
  if (paymentStatus === "pending" || paymentStatus === "paid" || paymentStatus === "refunded") {
    return paymentStatus;
  }

  if (refundedAt) {
    return "refunded";
  }

  return legacyStatus === "confirmed" ? "paid" : "pending";
}

function normalizeAppointmentSource(source: string | null): AppointmentSource {
  if (source === "public" || source === "dashboard" || source === "walk_in") {
    return source;
  }

  return "dashboard";
}

export function mapProfile(
  userProfile: UserProfileRow,
  business: BusinessRow,
  userEmail: string,
  referralSummary?: ReferralSummary
): Profile {
  const safeReferralSummary = referralSummary ?? createEmptyReferralSummary();
  const subscriptionAccessSource = referralSummary
    ? referralSummary.subscriptionAccessSource
    : business.subscription_tier !== "free"
      ? "manual"
      : "free";
  const subscriptionTier = getEffectiveSubscriptionTier(subscriptionAccessSource, business.subscription_tier, referralSummary?.subscriptionTier);

  return {
    firstName: userProfile.first_name,
    lastName: userProfile.last_name,
    email: userEmail,
    subscriptionTier,
    subscriptionAccessSource,
    referralSummary: {
      ...safeReferralSummary,
      subscriptionAccessSource
    },
    businessName: business.name,
    timeZone: business.timezone,
    businessSlug: business.public_slug ?? "",
    address: business.address ?? "",
    publicDescription: business.public_description ?? "",
    publicLogoUrl: normalizeStoredImageUrl(business.public_logo_url),
    publicOpeningHours: business.public_opening_hours ?? "",
    avatarUrl: normalizeStoredImageUrl(userProfile.avatar_url)
  };
}

export function createEmptyReferralSummary(): ReferralSummary {
  return {
    activeDaysRemaining: 0,
    availableDays: 0,
    availableRewardCount: 0,
    availableMonths: 0,
    isProgramActive: false,
    premiumReferralCount: 0,
    referralCode: "",
    referralLink: "",
    registeredCount: 0,
    subscriptionAccessSource: "free",
    usedMonths: 0
  };
}

export function mapPaymentSettings(row: PaymentSettingsRow | null): BusinessPaymentSettings {
  return {
    mercadoPago: {
      accessToken: "",
      publicKey: row?.mercadopago_public_key ?? "",
      isConfigured: Boolean(row?.allow_mercadopago)
    },
    transfers: {
      accountHolder: row?.transfer_account_holder ?? "",
      cbu: row?.transfer_cbu ?? "",
      alias: row?.transfer_alias ?? "",
      receiptWhatsapp: row?.transfer_receipt_whatsapp ?? ""
    }
  };
}

export function mapBusinessDayBlocks(rows: BusinessDayBlockRow[]): BusinessDayBlock[] {
  return rows
    .map((row) => ({
      id: row.id,
      startsOn: row.starts_on,
      startTime: row.start_time?.slice(0, 5) ?? null,
      endTime: row.end_time?.slice(0, 5) ?? null,
      endsOn: row.ends_on,
      reason: row.reason ?? "",
      employeeId: row.employee_id
    }))
    .sort((left, right) => left.startsOn.localeCompare(right.startsOn));
}

export function buildDashboardMetrics(appointments: Appointment[], referenceDate: string): DashboardMetric[] {
  const currentMonthAppointments = appointments.filter((appointment) => matchesMonth(appointment.date, referenceDate, 0));
  const previousMonthAppointments = appointments.filter((appointment) => matchesMonth(appointment.date, referenceDate, -1));
  const bookedAppointments = currentMonthAppointments.filter((appointment) => appointment.appointmentStatus !== "cancelled" && appointment.appointmentStatus !== "rescheduled");
  const previousBookedAppointments = previousMonthAppointments.filter((appointment) => appointment.appointmentStatus !== "cancelled" && appointment.appointmentStatus !== "rescheduled");
  const cancelledAppointments = currentMonthAppointments.filter((appointment) => appointment.appointmentStatus === "cancelled");
  const previousCancelledAppointments = previousMonthAppointments.filter((appointment) => appointment.appointmentStatus === "cancelled");
  const currentRevenue = buildStatisticsRevenue(currentMonthAppointments);
  const previousRevenue = buildStatisticsRevenue(previousMonthAppointments);
  const paidDelta = currentRevenue.capturedRevenue - previousRevenue.capturedRevenue;
  const pendingDelta = currentRevenue.pendingRevenue - previousRevenue.pendingRevenue;
  const bookedDelta = bookedAppointments.length - previousBookedAppointments.length;
  const cancelledDelta = cancelledAppointments.length - previousCancelledAppointments.length;

  return [
    {
      id: "revenue",
      labelKey: "collectedRevenue",
      value: formatCurrency(currentRevenue.capturedRevenue),
      trendValue: paidDelta,
      trendFormat: "currency",
      trendTone: getDeltaTone(paidDelta),
      trendContextKey: "monthComparison"
    },
    {
      id: "pending",
      labelKey: "pendingRevenue",
      value: formatCurrency(currentRevenue.pendingRevenue),
      trendValue: pendingDelta,
      trendFormat: "currency",
      trendTone: getInverseDeltaTone(pendingDelta),
      trendContextKey: "monthComparison"
    },
    {
      id: "booked",
      labelKey: "bookedAppointments",
      value: String(bookedAppointments.length),
      trendValue: bookedDelta,
      trendFormat: "count",
      trendTone: getDeltaTone(bookedDelta),
      trendContextKey: "monthComparison"
    },
    {
      id: "cancelled",
      labelKey: "cancelledAppointments",
      value: String(cancelledAppointments.length),
      trendValue: cancelledDelta,
      trendFormat: "count",
      trendTone: getInverseDeltaTone(cancelledDelta),
      trendContextKey: "monthComparison"
    }
  ];
}

function matchesMonth(dateValue: string, referenceDate: string, monthOffset: number) {
  const date = new Date(`${dateValue}T12:00:00`);
  const reference = new Date(`${referenceDate}T12:00:00`);
  reference.setDate(1);
  reference.setMonth(reference.getMonth() + monthOffset);

  return date.getFullYear() === reference.getFullYear() && date.getMonth() === reference.getMonth();
}

function getDeltaTone(delta: number): DashboardMetric["trendTone"] {
  if (delta > 0) {
    return "success";
  }

  if (delta < 0) {
    return "danger";
  }

  return "neutral";
}

function getInverseDeltaTone(delta: number): DashboardMetric["trendTone"] {
  if (delta > 0) {
    return "danger";
  }

  if (delta < 0) {
    return "success";
  }

  return "neutral";
}

export function getDefaultFocusedDate(_appointments: Appointment[], timeZone: string) {
  return formatTodayForTimeZone(timeZone);
}

export function mapScheduleToAvailabilityRows(
  schedule: ServiceSchedule,
  relationKey: "employee_id" | "service_id",
  relationValue: string
) {
  return dayKeys.flatMap((day) =>
    schedule[day].map((range) => ({
      [relationKey]: relationValue,
      weekday: getWeekdayFromDayKey(day),
      start_time: range.start,
      end_time: range.end
    }))
  );
}

function buildSchedule(rows: AvailabilityRow[]) {
  const schedule = createEmptySchedule();

  rows.forEach((row) => {
    const dayKey = weekdayToDayKey[row.weekday];
    const nextRange: TimeRange = {
      id: row.id,
      start: row.start_time.slice(0, 5),
      end: row.end_time.slice(0, 5)
    };

    schedule[dayKey] = [...schedule[dayKey], nextRange].sort((left, right) => left.start.localeCompare(right.start));
  });

  return schedule;
}

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "NA";
}

function getWeekdayFromDayKey(dayKey: DayKey) {
  const entry = Object.entries(weekdayToDayKey).find(([, value]) => value === dayKey);

  if (!entry) {
    throw new Error(`Unsupported day key: ${dayKey}`);
  }

  return Number(entry[0]);
}
