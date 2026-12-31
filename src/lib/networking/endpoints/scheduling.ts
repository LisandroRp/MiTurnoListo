"use client";

import { loadSpecialAvailability } from "@/lib/networking/special-availability";
import { SpecialAvailability, BusinessDayBlock, BusinessPaymentSettings, BusinessProfile, Locale, ThemeId } from "@/features/scheduling/types";
import { defaultCancellationLeadMinutes } from "@/features/scheduling/service-cancellation-policy";
import { getNextEmployeeColor } from "@/features/scheduling/employee-colors";
import { getSupabaseBrowserClient } from "@/lib/networking/clients/supabase-browser";
import {
  buildDashboardMetrics,
  createEmptySchedule,
  getDefaultFocusedDate,
  mapBusinessDayBlocks,
  mapAppointments,
  mapEmployees,
  mapProfile,
  mapServices,
  themeOptions
} from "@/lib/networking/mappers/scheduling";
import { getAccessToken } from "@/lib/networking/endpoints/auth";
import { getPaymentSettings, savePaymentSettings as savePaymentSettingsRequest } from "@/lib/networking/endpoints/payment-settings";
import { getReferralSummary } from "@/lib/networking/endpoints/referrals";
import {
  cancelProSubscription,
  createProSubscriptionCheckout,
  syncProSubscriptionStatus
} from "@/lib/networking/endpoints/subscription";
import { getBrowserTimeZone } from "@/lib/networking/utils/date-time";

type SchedulingSnapshot = {
  appointments: ReturnType<typeof mapAppointments>;
  businessDayBlocks: ReturnType<typeof mapBusinessDayBlocks>;
  businessId: string;
  dashboardMetrics: ReturnType<typeof buildDashboardMetrics>;
  employees: ReturnType<typeof mapEmployees>;
  focusedDate: string;
  locale: Locale;
  paymentSettings: BusinessPaymentSettings;
  profile: ReturnType<typeof mapProfile>;
  services: ReturnType<typeof mapServices>;
  theme: ThemeId;
  timeZone: string;
  themeOptions: ThemeId[];
};

type ServiceInput = SchedulingSnapshot["services"][number];
type EmployeeInput = SchedulingSnapshot["employees"][number];
type AppointmentInput = SchedulingSnapshot["appointments"][number];
type BusinessDayBlockInput = SchedulingSnapshot["businessDayBlocks"][number];
export type SchedulingSnapshotScope =
  | "booking"
  | "calendar"
  | "customers"
  | "messages"
  | "dashboard"
  | "payments"
  | "paymentMethods"
  | "personnel"
  | "profile"
  | "referrals"
  | "services"
  | "statistics";

type LoadSchedulingSnapshotOptions = {
  scope?: SchedulingSnapshotScope;
};

type SchedulingSnapshotScopeConfig = {
  includeAppointments: boolean;
  includeBusinessDayBlocks: boolean;
  includeEmployeeAvailability: boolean;
  includeEmployees: boolean;
  includePaymentSettings: boolean;
  includeServiceAddons: boolean;
  includeServiceAvailability: boolean;
  includeServiceEmployees: boolean;
  includeServices: boolean;
};

type WorkspaceLoadErrorCode =
  | "workspace_business_missing"
  | "workspace_membership_missing"
  | "workspace_profile_missing";

const emptyPaymentSettings: BusinessPaymentSettings = {
  mercadoPago: {
    accessToken: "",
    publicKey: "",
    isConfigured: false
  },
  transfers: {
    accountHolder: "",
    cbu: "",
    alias: "",
    receiptWhatsapp: ""
  }
};

export class WorkspaceLoadError extends Error {
  code: WorkspaceLoadErrorCode;

  constructor(code: WorkspaceLoadErrorCode, message: string) {
    super(message);
    this.name = "WorkspaceLoadError";
    this.code = code;
  }
}

export function isRecoverableWorkspaceLoadError(error: unknown) {
  return error instanceof WorkspaceLoadError;
}

export async function loadSchedulingSnapshot({ scope = "dashboard" }: LoadSchedulingSnapshotOptions = {}) {
  const supabase = getSupabaseBrowserClient();
  const scopeConfig = getSchedulingSnapshotScopeConfig(scope);
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    throw new Error("Authenticated user not found.");
  }

  const user = authData.user;

  const { data: membership, error: membershipError } = await supabase
    .from("business_memberships")
    .select("business_id, locale, theme")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    throw new Error("Business membership not found.");
  }

  if (!membership) {
    throw new WorkspaceLoadError("workspace_membership_missing", "Business membership not found.");
  }

  const businessId = membership.business_id;
  const employeesRequest = Promise.resolve(scopeConfig.includeEmployees
    ? supabase
      .from("employees")
      .select("id, name, role, description, image_url, color_token, is_public, is_active")
      .eq("business_id", businessId)
      .order("is_active", { ascending: false })
      .order("name", { ascending: true })
    : createSkippedQueryResult([]));
  const servicesRequest = Promise.resolve(scopeConfig.includeServices
    ? supabase
      .from("services")
      .select("id, public_slug, name, description, price_amount, deposit_amount, duration_minutes, capacity, reservation_lead_minutes, cancellation_lead_minutes, payment_mode, is_public, is_active, hide_price_publicly, inherit_employee_hours, custom_fields")
      .eq("business_id", businessId)
      .order("is_active", { ascending: false })
      .order("name", { ascending: true })
    : createSkippedQueryResult([]));

  const [
    userProfileResult,
    businessResult,
    employeeResult,
    employeeAvailabilityResult,
    serviceResult,
    serviceEmployeeResult,
    serviceAvailabilityResult,
    serviceAddonResult,
    appointmentResult,
    businessDayBlockResult,
    paymentSettings,
    referralSummary,
    specialAvailability
  ] = await Promise.all([
    supabase
      .from("user_profiles")
      .select("first_name, last_name, avatar_url")
      .eq("id", user.id)
      .limit(1)
      .single(),
    supabase
      .from("businesses")
      .select("name, public_slug, address, public_description, public_logo_url, public_opening_hours, subscription_tier, timezone")
      .eq("id", businessId)
      .limit(1)
      .single(),
    employeesRequest,
    scopeConfig.includeEmployeeAvailability
      ? employeesRequest.then(async ({ data, error }) => {
        if (error || !data?.length) {
          return createSkippedQueryResult([]);
        }

        return await supabase
          .from("employee_weekly_availability")
          .select("id, employee_id, weekday, start_time, end_time")
          .in("employee_id", data.map((employee) => employee.id));
      })
      : createSkippedQueryResult([]),
    servicesRequest,
    scopeConfig.includeServiceEmployees
      ? servicesRequest.then(async ({ data, error }) => {
        if (error || !data?.length) {
          return createSkippedQueryResult([]);
        }

        return await supabase
          .from("service_employees")
          .select("service_id, employee_id")
          .in("service_id", data.map((service) => service.id));
      })
      : createSkippedQueryResult([]),
    scopeConfig.includeServiceAvailability
      ? servicesRequest.then(async ({ data, error }) => {
        if (error || !data?.length) {
          return createSkippedQueryResult([]);
        }

        return await supabase
          .from("service_weekly_availability")
          .select("id, service_id, weekday, start_time, end_time")
          .in("service_id", data.map((service) => service.id));
      })
      : createSkippedQueryResult([]),
    scopeConfig.includeServiceAddons
      ? servicesRequest.then(async ({ data, error }) => {
        if (error || !data?.length) {
          return createSkippedQueryResult([]);
        }

        return await supabase
          .from("service_addons")
          .select("id, service_id, name, price_amount, is_active, sort_order")
          .in("service_id", data.map((service) => service.id));
      })
      : createSkippedQueryResult([]),
    scopeConfig.includeAppointments
      ? supabase
        .from("appointments")
        .select("id, service_id, employee_id, starts_at, ends_at, status, appointment_status, payment_status, source, total_amount, payment_note, created_at, payment_confirmed_at, selected_payment_method, refunded_at, party_size, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot, custom_field_responses")
        .eq("business_id", businessId)
        .order("starts_at", { ascending: true })
      : createSkippedQueryResult([]),
    scopeConfig.includeBusinessDayBlocks
      ? supabase
        .from("business_day_blocks")
        .select("id, starts_on, ends_on, reason, employee_id, start_time, end_time")
        .eq("business_id", businessId)
        .order("starts_on", { ascending: true })
      : createSkippedQueryResult([]),
    scopeConfig.includePaymentSettings
      ? getPaymentSettings(businessId)
      : Promise.resolve(emptyPaymentSettings),
    shouldLoadReferralSummary(scope)
      ? getReferralSummary().catch(() => null)
      : Promise.resolve(null),
    scopeConfig.includeServices ? loadSpecialAvailability(supabase, businessId) : Promise.resolve([])
  ]);

  if (isMissingSingleRowError(userProfileResult.error)) {
    throw new WorkspaceLoadError("workspace_profile_missing", "User profile not found.");
  }

  if (isMissingSingleRowError(businessResult.error)) {
    throw new WorkspaceLoadError("workspace_business_missing", "Business not found.");
  }

  if (userProfileResult.error || businessResult.error || employeeResult.error || employeeAvailabilityResult.error) {
    throw new Error("Unable to load the user workspace.");
  }

  if (serviceResult.error || serviceEmployeeResult.error || serviceAvailabilityResult.error || serviceAddonResult.error || appointmentResult.error || businessDayBlockResult.error) {
    throw new Error("Unable to load scheduling data.");
  }

  const timeZone = businessResult.data.timezone;
  const employees = mapEmployees(
    employeeResult.data ?? [],
    (employeeAvailabilityResult.data ?? []).filter((row) =>
      (employeeResult.data ?? []).some((employee) => employee.id === row.employee_id)
    )
  );
  const services = mapServices(
    serviceResult.data ?? [],
    (serviceEmployeeResult.data ?? []).filter((row) =>
      (serviceResult.data ?? []).some((service) => service.id === row.service_id)
    ),
    (serviceAvailabilityResult.data ?? []).filter((row) =>
      (serviceResult.data ?? []).some((service) => service.id === row.service_id)
    ),
    (serviceAddonResult.data ?? []).filter((row) =>
      (serviceResult.data ?? []).some((service) => service.id === row.service_id)
    ),
    specialAvailability
  );
  const appointments = mapAppointments(appointmentResult.data ?? [], timeZone);
  const businessDayBlocks = mapBusinessDayBlocks(businessDayBlockResult.data ?? []);
  const focusedDate = getDefaultFocusedDate(appointments, timeZone);
  const profile = mapProfile(userProfileResult.data, businessResult.data, user.email ?? "", referralSummary ?? undefined);

  return {
    appointments,
    businessDayBlocks,
    businessId,
    dashboardMetrics: buildDashboardMetrics(appointments, focusedDate),
    employees,
    focusedDate,
    locale: membership.locale,
    paymentSettings,
    profile,
    services,
    theme: membership.theme,
    timeZone,
    themeOptions
  } satisfies SchedulingSnapshot;
}

export async function updateSchedulingPreferences({
  businessId,
  locale,
  theme
}: {
  businessId: string;
  locale?: Locale;
  theme?: ThemeId;
}) {
  const supabase = getSupabaseBrowserClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError || !authData.user) {
    throw new Error("Authenticated user not found.");
  }

  const { error } = await supabase
    .from("business_memberships")
    .update({
      ...(locale ? { locale } : {}),
      ...(theme ? { theme } : {})
    })
    .eq("business_id", businessId)
    .eq("user_id", authData.user.id);

  if (error) {
    throw new Error("Unable to update preferences.");
  }
}

export async function startProSubscription(businessId: string, plan: "pro" | "unlimited" = "pro") {
  return createProSubscriptionCheckout(businessId, plan);
}

export async function deleteProSubscription(businessId: string) {
  return cancelProSubscription(businessId);
}

export async function refreshWorkspaceSubscription(businessId: string, preapprovalId?: string) {
  return syncProSubscriptionStatus(businessId, preapprovalId);
}

export async function saveEmployee(businessId: string, employee: EmployeeInput) {
  await runSchedulingMutation({
    action: "saveEmployee",
    businessId,
    employee
  });
}

export async function updateEmployeeVisibility(businessId: string, employeeId: string, isVisible: boolean) {
  await runSchedulingMutation({
    action: "updateEmployeeVisibility",
    businessId,
    employeeId,
    isVisible
  });
}

export async function archiveEmployee(businessId: string, employeeId: string) {
  await runSchedulingMutation({
    action: "archiveEmployee",
    businessId,
    employeeId
  });
}

export async function unarchiveEmployee(businessId: string, employeeId: string) {
  await runSchedulingMutation({
    action: "unarchiveEmployee",
    businessId,
    employeeId
  });
}

export async function deleteEmployee(businessId: string, employeeId: string) {
  await runSchedulingMutation({
    action: "deleteEmployee",
    businessId,
    employeeId
  });
}

export async function saveService(businessId: string, service: ServiceInput) {
  await runSchedulingMutation({
    action: "saveService",
    businessId,
    service
  });
}

export async function archiveService(businessId: string, serviceId: string) {
  await runSchedulingMutation({
    action: "archiveService",
    businessId,
    serviceId
  });
}

export async function unarchiveService(businessId: string, serviceId: string) {
  await runSchedulingMutation({
    action: "unarchiveService",
    businessId,
    serviceId
  });
}

export async function deleteService(businessId: string, serviceId: string) {
  await runSchedulingMutation({
    action: "deleteService",
    businessId,
    serviceId
  });
}

export async function saveSpecialAvailability(businessId: string, opening: SpecialAvailability) {
  return runSchedulingMutation({ action: "saveSpecialAvailability", businessId, opening });
}

export async function deleteSpecialAvailability(businessId: string, openingId: string) {
  return runSchedulingMutation({ action: "deleteSpecialAvailability", businessId, openingId });
}

export async function saveBusinessDayBlock(businessId: string, dayBlock: BusinessDayBlockInput) {
  await runSchedulingMutation({
    action: "saveBusinessDayBlock",
    businessId,
    dayBlock
  });
}

export async function deleteBusinessDayBlock(businessId: string, dayBlockId: string) {
  await runSchedulingMutation({
    action: "deleteBusinessDayBlock",
    businessId,
    dayBlockId
  });
}

export async function deleteAppointment(businessId: string, appointmentId: string, cancellationReason: string) {
  await runSchedulingMutation({
    action: "cancelAppointment",
    appointmentId,
    businessId,
    cancellationReason
  });
}

export async function markAppointmentPaid(businessId: string, appointmentId: string, amount?: number, paymentNote?: string) {
  await runSchedulingMutation({
    action: "markAppointmentPaid",
    appointmentId,
    businessId,
    ...(amount !== undefined ? { amount } : {}),
    ...(paymentNote !== undefined ? { paymentNote } : {})
  });
}

export async function markAppointmentNoShow(businessId: string, appointmentId: string) {
  await runSchedulingMutation({
    action: "markAppointmentNoShow",
    appointmentId,
    businessId
  });
}

export async function rescheduleAppointment({
  appointmentId,
  businessId,
  date,
  employeeId,
  endTime,
  startTime
}: {
  appointmentId: string;
  businessId: string;
  date: string;
  employeeId: string;
  endTime: string;
  startTime: string;
}) {
  await runSchedulingMutation({
    action: "rescheduleAppointment",
    appointmentId,
    businessId,
    date,
    employeeId,
    endTime,
    startTime
  });
}

export async function createDashboardAppointment({
  addonIds = [],
  appointment,
  businessId,
  service
}: {
  addonIds?: string[];
  appointment: AppointmentInput;
  businessId: string;
  service: ServiceInput;
}) {
  const timeZone = getBrowserTimeZone();
  await runSchedulingMutation({
    action: "createAppointment",
    businessId,
    appointment,
    addonIds,
    service,
    timeZone
  });
}

export async function savePaymentSettings(businessId: string, settings: BusinessPaymentSettings) {
  return savePaymentSettingsRequest(businessId, settings);
}

export async function saveBusinessProfile(businessId: string, profile: BusinessProfile) {
  const token = await getAccessToken();
  const response = await fetch("/api/business-profile", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({
      businessId,
      profile
    })
  });
  const payload = await response.json().catch(() => null) as { error?: string; profile?: BusinessProfile } | null;

  if (!response.ok || !payload?.profile) {
    throw new Error(payload?.error ?? "Unable to save business profile.");
  }

  return payload.profile;
}

export async function saveProfileAvatar(businessId: string, avatarUrl: string) {
  const token = await getAccessToken();
  const response = await fetch("/api/profile/avatar", {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({
      avatarUrl,
      businessId
    })
  });
  const payload = await response.json().catch(() => null) as { avatarUrl?: string; error?: string } | null;

  if (!response.ok || !payload) {
    throw new Error(payload?.error ?? "Unable to save profile image.");
  }

  return payload.avatarUrl ?? "";
}

async function runSchedulingMutation(payload: unknown) {
  const accessToken = await getAccessToken();

  if (!accessToken) {
    throw new Error("Authenticated session not found.");
  }

  const response = await fetch("/api/scheduling/mutations", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    throw new Error(await getMutationErrorMessage(response));
  }
}

async function getMutationErrorMessage(response: Response) {
  try {
    const payload = await response.json() as {
      error?: string;
    };

    if (payload.error?.trim()) {
      return payload.error;
    }
  } catch {
    return "Unable to save changes.";
  }

  return "Unable to save changes.";
}

export function createNewEmployeeDraft(employees: readonly { color: string }[] = []) {
  return {
    id: globalThis.crypto.randomUUID(),
    name: "",
    role: "",
    description: "",
    imageUrl: "",
    color: getNextEmployeeColor(employees),
    initials: "NA",
    isVisible: true,
    isArchived: false,
    schedule: createEmptySchedule()
  };
}

export function createNewServiceDraft() {
  return {
    id: globalThis.crypto.randomUUID(),
    publicSlug: "",
    name: "",
    description: "",
    price: 0,
    inheritEmployeeHours: true,
    hidePricePublicly: false,
    capacity: 1,
    deposit: 0,
    durationMinutes: 0,
    paymentMethod: "cash" as const,
    isVisible: true,
    isArchived: false,
    reservationLeadMinutes: 0,
    cancellationLeadMinutes: defaultCancellationLeadMinutes,
    schedule: createEmptySchedule(),
    employeeIds: [],
    addons: [],
    customFields: []
  };
}

function isMissingSingleRowError(error: unknown) {
  if (!error || typeof error !== "object" || !("code" in error)) {
    return false;
  }

  return error.code === "PGRST116";
}

function createSkippedQueryResult<T>(data: T) {
  return {
    data,
    error: null
  };
}

function shouldLoadReferralSummary(scope: SchedulingSnapshotScope) {
  return scope === "referrals";
}

export function getSchedulingSnapshotScopeConfig(scope: SchedulingSnapshotScope): SchedulingSnapshotScopeConfig {
  const baseConfig: SchedulingSnapshotScopeConfig = {
    includeAppointments: false,
    includeBusinessDayBlocks: false,
    includeEmployeeAvailability: false,
    includeEmployees: false,
    includePaymentSettings: false,
    includeServiceAddons: false,
    includeServiceAvailability: false,
    includeServiceEmployees: false,
    includeServices: false
  };

  const scopedConfig: Record<SchedulingSnapshotScope, Partial<SchedulingSnapshotScopeConfig>> = {
    booking: {
      includeAppointments: true,
      includeBusinessDayBlocks: true,
      includeEmployeeAvailability: true,
      includeEmployees: true,
      includeServiceAddons: true,
      includeServiceAvailability: true,
      includeServiceEmployees: true,
      includeServices: true
    },
    calendar: {
      includeAppointments: true,
      includeBusinessDayBlocks: true,
      includeEmployeeAvailability: true,
      includeEmployees: true,
      includeServiceAvailability: true,
      includeServiceEmployees: true,
      includeServices: true
    },
    customers: {},
    messages: { includeServices: true },
    dashboard: {
      includeAppointments: true,
      includeEmployeeAvailability: true,
      includeEmployees: true,
      includeServiceEmployees: true,
      includeServices: true
    },
    payments: {},
    paymentMethods: {
      includePaymentSettings: true
    },
    personnel: {
      includeAppointments: true,
      includeEmployeeAvailability: true,
      includeEmployees: true,
      includeServiceEmployees: true,
      includeServices: true
    },
    profile: {},
    referrals: {},
    services: {
      includeAppointments: true,
      includeEmployeeAvailability: true,
      includeEmployees: true,
      includePaymentSettings: true,
      includeServiceAddons: true,
      includeServiceAvailability: true,
      includeServiceEmployees: true,
      includeServices: true
    },
    statistics: {
      includeBusinessDayBlocks: true,
      includeEmployeeAvailability: true,
      includeServiceAvailability: true,
      includeServiceEmployees: true,
      includeAppointments: true,
      includeEmployees: true,
      includeServices: true
    }
  };

  return {
    ...baseConfig,
    ...scopedConfig[scope]
  };
}
