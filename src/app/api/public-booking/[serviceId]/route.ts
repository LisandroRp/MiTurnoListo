import { loadSpecialAvailability } from "@/lib/networking/special-availability";
import { NextRequest, NextResponse } from "next/server";

import {
  getAvailablePaymentOptions,
  getAvailableSlotsForEmployee,
  sanitizePublicDayBlocks
} from "@/features/booking-flow/utils/booking";
import { freePlanLimits, getPlanLimitMessage } from "@/features/scheduling/plan-limits";
import { buildCustomFieldResponses } from "@/features/scheduling/service-custom-fields";
import { AppointmentStatus, PaymentMethod, ServiceAddon } from "@/features/scheduling/types";
import { sendBookingCreatedEmails } from "@/lib/email/booking-emails";
import { createMercadoPagoPreference, getMercadoPagoPublicOrigin } from "@/lib/mercadopago/checkout";
import { createApiErrorResponse } from "@/lib/networking/api-errors";
import { getSupabaseAdminClient } from "@/lib/networking/clients/supabase-admin";
import { getPlanPublicAccess } from "@/lib/networking/plan-public-access";
import {
  mapAppointments,
  mapBusinessDayBlocks,
  mapEmployees,
  mapPaymentSettings,
  mapServices
} from "@/lib/networking/mappers/scheduling";
import { businessClock, buildIsoInTimeZone, formatDateForTimeZone } from "@/lib/networking/utils/date-time";
import { notifyPlanLimitReached } from "@/lib/notifications/plan-limits";
import { reconcileExpiredReferralTierForBusiness } from "@/lib/referrals";
import { isUuid } from "@/lib/slugs";

type RouteContext = {
  params: Promise<{
    serviceId: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  const { serviceId: serviceKey } = await context.params;
  const businessKey = request.nextUrl.searchParams.get("business")?.trim() || "";
  const supabase = getSupabaseAdminClient();
  const { data: service, error: serviceError } = await resolvePublicBookingService({
    businessKey,
    requirePublic: false,
    serviceKey,
    supabase
  });

  if (serviceError || !service) {
    return NextResponse.json({ error: "Service not found." }, { status: 404 });
  }

  const businessId = service.business_id;

  if (!service.is_active || !service.is_public) {
    return getUnavailableBookingResponse(supabase, businessId, "SERVICE_NOT_PUBLIC");
  }

  const [
    businessResult,
    membershipResult,
    serviceEmployeesResult,
    serviceAvailabilityResult,
    employeesResult,
    businessDayBlockResult,
    paymentSettingsResult,
    serviceAddonsResult
  ] = await Promise.all([
    supabase
      .from("businesses")
      .select("name, address, public_description, public_logo_url, public_opening_hours, timezone, subscription_tier")
      .eq("id", businessId)
      .limit(1)
      .single(),
    supabase
      .from("business_memberships")
      .select("locale, theme")
      .eq("business_id", businessId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("service_employees")
      .select("service_id, employee_id")
      .eq("service_id", service.id),
    supabase
      .from("service_weekly_availability")
      .select("id, service_id, weekday, start_time, end_time")
      .eq("service_id", service.id),
    supabase
      .from("employees")
      .select("id, name, role, description, image_url, color_token, is_public, is_active")
      .eq("business_id", businessId)
      .eq("is_active", true)
      .eq("is_public", true)
      .order("name", { ascending: true }),
    supabase
      .from("business_day_blocks")
      .select("id, starts_on, ends_on, reason, employee_id, start_time, end_time")
      .eq("business_id", businessId)
      .order("starts_on", { ascending: true }),
    supabase
      .from("business_payment_settings")
      .select("allow_mercadopago, mercadopago_public_key, transfer_account_holder, transfer_cbu, transfer_alias, transfer_receipt_whatsapp")
      .eq("business_id", businessId)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("service_addons")
      .select("id, service_id, name, price_amount, is_active, sort_order")
      .eq("service_id", service.id)
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
  ]);

  if (
    businessResult.error ||
    membershipResult.error ||
    serviceEmployeesResult.error ||
    serviceAvailabilityResult.error ||
    employeesResult.error ||
    businessDayBlockResult.error ||
    paymentSettingsResult.error ||
    serviceAddonsResult.error
  ) {
    return NextResponse.json({ error: "Unable to load booking data." }, { status: 500 });
  }

  const limitResult = await getMonthlyAppointmentLimitStatus(
    supabase,
    businessId,
    businessResult.data.subscription_tier
  );

  if ("response" in limitResult) {
    return limitResult.response;
  }

  let publicPlanAccess;

  try {
    publicPlanAccess = await getPlanPublicAccess(supabase, businessId, limitResult.currentTier);
  } catch {
    return NextResponse.json({ error: "Unable to validate plan access." }, { status: 500 });
  }

  if (publicPlanAccess && !publicPlanAccess.serviceIds.has(service.id)) {
    return getUnavailableBookingResponse(supabase, businessId, "SERVICE_NOT_PUBLIC");
  }

  const assignedEmployeeIds = (serviceEmployeesResult.data ?? []).map((row) => row.employee_id);
  const availableEmployeeIds = new Set(
    (employeesResult.data ?? [])
      .filter((employee) => assignedEmployeeIds.includes(employee.id) && (!publicPlanAccess || publicPlanAccess.employeeIds.has(employee.id)))
      .map((employee) => employee.id)
  );
  if (!availableEmployeeIds.size) {
    return getUnavailableBookingResponse(supabase, businessId, "NO_VISIBLE_EMPLOYEES");
  }
  const [employeeAvailabilityResult, appointmentsResult, fullMonths] = await Promise.all([
    supabase.from("employee_weekly_availability")
      .select("id, employee_id, weekday, start_time, end_time")
      .in("employee_id", [...availableEmployeeIds]),
    supabase
      .from("appointments")
      .select("id, service_id, employee_id, starts_at, ends_at, status, appointment_status, payment_status, source, total_amount, selected_payment_method, refunded_at, party_size, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot, custom_field_responses")
      .eq("business_id", businessId)
      .in("employee_id", [...availableEmployeeIds])
      .in("status", ["pending", "confirmed"] satisfies AppointmentStatus[]),
    supabase.rpc("full_public_booking_months", { p_business_id: businessId })
  ]);
  if (employeeAvailabilityResult.error || appointmentsResult.error || fullMonths.error) {
    return NextResponse.json({ error: "Unable to load booking data." }, { status: 500 });
  }
  const employees = mapEmployees(
    (employeesResult.data ?? []).filter((employee) => availableEmployeeIds.has(employee.id)),
    employeeAvailabilityResult.data ?? []
  );

  const serviceModel = mapServices(
    [service],
    (serviceEmployeesResult.data ?? []).filter((row) => availableEmployeeIds.has(row.employee_id)),
    serviceAvailabilityResult.data ?? [],
    serviceAddonsResult.data ?? [],
    (await loadSpecialAvailability(supabase, businessId, service.id))
      .map((opening) => ({ ...opening, employeeIds: opening.employeeIds.filter((id) => availableEmployeeIds.has(id)) }))
      .filter((opening) => opening.employeeIds.length > 0)
  )[0];
  const appointments = mapAppointments(
    appointmentsResult.data ?? [],
    businessResult.data.timezone
  ).map((appointment) => ({
    ...appointment,
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    customFieldResponses: [],
    revenue: 0,
    paymentMethod: (appointment.paymentMethod === "mixed" ? "cash" : appointment.paymentMethod) as PaymentMethod
  }));
  const businessDayBlocks = mapBusinessDayBlocks(businessDayBlockResult.data ?? []);

  return NextResponse.json({
    appointments,
    timeZone: businessResult.data.timezone,
    fullMonths: fullMonths.data ?? [],
    address: businessResult.data.address ?? "",
    businessName: businessResult.data.name,
    businessDayBlocks: sanitizePublicDayBlocks(businessDayBlocks),
    employees,
    locale: membershipResult.data?.locale ?? "es",
    paymentSettings: mapPaymentSettings(paymentSettingsResult.data),
    publicDescription: businessResult.data.public_description ?? "",
    publicLogoUrl: businessResult.data.public_logo_url ?? "",
    publicOpeningHours: businessResult.data.public_opening_hours ?? "",
    service: serviceModel,
    theme: membershipResult.data?.theme ?? "coral"
  });
}

async function getUnavailableBookingResponse(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  businessId: string,
  reason: "NO_VISIBLE_EMPLOYEES" | "SERVICE_NOT_PUBLIC"
) {
  const [businessResult, membershipResult] = await Promise.all([
    supabase
      .from("businesses")
      .select("name, public_logo_url")
      .eq("id", businessId)
      .limit(1)
      .single(),
    supabase
      .from("business_memberships")
      .select("locale, theme")
      .eq("business_id", businessId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle()
  ]);

  if (businessResult.error || membershipResult.error) {
    return NextResponse.json({ error: "SERVICE_UNAVAILABLE", reason }, { status: 404 });
  }

  return NextResponse.json({
    businessName: businessResult.data.name,
    error: "SERVICE_UNAVAILABLE",
    locale: membershipResult.data?.locale ?? "es",
    publicLogoUrl: businessResult.data.public_logo_url ?? "",
    reason,
    theme: membershipResult.data?.theme ?? "coral"
  }, { status: 404 });
}

export async function POST(request: NextRequest, context: RouteContext) {
  const { serviceId: serviceKey } = await context.params;
  const businessKey = request.nextUrl.searchParams.get("business")?.trim() || "";
  const payload = await request.json() as {
    customer?: {
      email?: string;
      fullName?: string;
      phone?: string;
    };
    employeeId?: string;
    partySize?: number;
    paymentMethod?: Exclude<PaymentMethod, "mixed">;
    addonIds?: string[];
    customFieldResponses?: Record<string, string>;
    timeZone?: string;
    slot?: {
      date?: string;
      endTime?: string;
      startTime?: string;
    };
  };

  if (
    !payload.customer?.fullName?.trim() ||
    !payload.customer.email?.trim() ||
    !isValidEmail(payload.customer.email) ||
    !payload.customer.phone?.trim() ||
    !payload.employeeId ||
    !payload.partySize ||
    !payload.paymentMethod ||
    !payload.timeZone?.trim() ||
    !payload.slot?.date ||
    !payload.slot.startTime ||
    !payload.slot.endTime
  ) {
    return NextResponse.json({ error: "Invalid booking payload." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdminClient();
    const customer = {
      email: payload.customer.email.trim().toLowerCase(),
      fullName: payload.customer.fullName.trim(),
      phone: payload.customer.phone.trim()
    };

    const { data: service, error: serviceError } = await resolvePublicBookingService({
      businessKey,
      requirePublic: true,
      serviceKey,
      supabase
    });

    if (serviceError || !service) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }

    const [
      businessResult,
      serviceEmployeesResult,
      serviceAvailabilityResult,
      employeeResult,
      employeeAvailabilityResult,
      appointmentsResult,
      businessDayBlockResult,
      paymentSettingsResult,
      serviceAddonsResult
    ] = await Promise.all([
      supabase
        .from("businesses")
        .select("timezone, subscription_tier")
        .eq("id", service.business_id)
        .limit(1)
        .single(),
      supabase
        .from("service_employees")
        .select("service_id, employee_id")
        .eq("service_id", service.id),
      supabase
        .from("service_weekly_availability")
        .select("id, service_id, weekday, start_time, end_time")
        .eq("service_id", service.id),
      supabase
        .from("employees")
        .select("id, name, role, description, image_url, color_token, is_public, is_active")
        .eq("business_id", service.business_id)
        .eq("id", payload.employeeId)
        .eq("is_active", true)
        .eq("is_public", true)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("employee_weekly_availability")
        .select("id, employee_id, weekday, start_time, end_time")
        .eq("employee_id", payload.employeeId),
      supabase
        .from("appointments")
        .select("id, service_id, employee_id, starts_at, ends_at, status, appointment_status, payment_status, source, total_amount, selected_payment_method, refunded_at, party_size, customer_name_snapshot, customer_email_snapshot, customer_phone_snapshot, custom_field_responses")
        .eq("business_id", service.business_id)
        .eq("employee_id", payload.employeeId)
        .in("status", ["pending", "confirmed"] satisfies AppointmentStatus[]),
      supabase
        .from("business_day_blocks")
        .select("id, starts_on, ends_on, reason, employee_id, start_time, end_time")
        .eq("business_id", service.business_id),
      supabase
        .from("business_payment_settings")
        .select("allow_mercadopago, mercadopago_public_key, mercadopago_access_token, transfer_account_holder, transfer_cbu, transfer_alias, transfer_receipt_whatsapp")
        .eq("business_id", service.business_id)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("service_addons")
        .select("id, service_id, name, price_amount, is_active, sort_order")
        .eq("service_id", service.id)
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
    ]);

    if (
      businessResult.error ||
      serviceEmployeesResult.error ||
      serviceAvailabilityResult.error ||
      employeeResult.error ||
      employeeAvailabilityResult.error ||
      appointmentsResult.error ||
      businessDayBlockResult.error ||
      paymentSettingsResult.error ||
      serviceAddonsResult.error ||
      !employeeResult.data
    ) {
      return NextResponse.json({ error: "Unable to validate the booking." }, { status: 500 });
    }

    const timeZone = businessResult.data.timezone;
    const startsAt = buildIsoInTimeZone(payload.slot.date, payload.slot.startTime, timeZone);
    const endsAt = buildIsoInTimeZone(payload.slot.date, payload.slot.endTime, timeZone);
    const limitResult = await getMonthlyAppointmentLimitStatus(
      supabase,
      service.business_id,
      businessResult.data.subscription_tier,
      { date: payload.slot.date, timeZone }
    );

    if ("response" in limitResult) {
      return limitResult.response;
    }

    let publicPlanAccess;

    try {
      publicPlanAccess = await getPlanPublicAccess(supabase, service.business_id, limitResult.currentTier);
    } catch {
      return NextResponse.json({ error: "Unable to validate plan access." }, { status: 500 });
    }

    if (publicPlanAccess && !publicPlanAccess.serviceIds.has(service.id)) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }

    if (publicPlanAccess && !publicPlanAccess.employeeIds.has(payload.employeeId)) {
      return NextResponse.json({ error: "The selected professional is not available for this service." }, { status: 400 });
    }

    const assignedEmployeeIds = (serviceEmployeesResult.data ?? []).map((row) => row.employee_id);

    if (!assignedEmployeeIds.includes(payload.employeeId)) {
      return NextResponse.json({ error: "The selected professional is not available for this service." }, { status: 400 });
    }

    const employee = mapEmployees(
      [employeeResult.data],
      employeeAvailabilityResult.data ?? []
    )[0];
    const serviceModel = mapServices(
      [service],
      serviceEmployeesResult.data ?? [],
      serviceAvailabilityResult.data ?? [],
      serviceAddonsResult.data ?? [],
      await loadSpecialAvailability(supabase, service.business_id, service.id)
    )[0];

    if (!employee || !serviceModel) {
      return NextResponse.json({ error: "Unable to validate the booking." }, { status: 500 });
    }

    const appointments = mapAppointments(
      appointmentsResult.data ?? [],
      businessResult.data.timezone
    );
    const businessDayBlocks = mapBusinessDayBlocks(businessDayBlockResult.data ?? []);
    const paymentSettings = mapPaymentSettings(paymentSettingsResult.data);
    const availablePaymentOptions = getAvailablePaymentOptions(serviceModel, paymentSettings);
    const requestedPaymentOption = mapPaymentMethodToOption(payload.paymentMethod);

    if (!availablePaymentOptions.includes(requestedPaymentOption)) {
      return NextResponse.json({ error: "Este medio de pago ya no está disponible. Elegí otro." }, { status: 400 });
    }

    const availableSlots = getAvailableSlotsForEmployee(
      serviceModel,
      employee,
      appointments,
      new Date(`${payload.slot.date}T12:00:00`),
      payload.partySize,
      businessClock(timeZone),
      businessDayBlocks
    );
    const selectedSlot = availableSlots.find((slot) => (
      slot.date === payload.slot?.date &&
      slot.startTime === payload.slot?.startTime &&
      slot.endTime === payload.slot?.endTime
    ));

    if (!selectedSlot) {
      return NextResponse.json({ error: "Ese horario ya fue reservado. Elegí otro." }, { status: 409 });
    }

    const bookingDateLimitResult = await enforceCustomerBookingLimitForSelectedDate(
      supabase,
      service.business_id,
      customer.email,
      payload.slot.date,
      businessResult.data.timezone
    );

    if ("response" in bookingDateLimitResult) {
      return bookingDateLimitResult.response;
    }

    const submissionDayLimitResult = await enforceCustomerBookingSubmissionLimitPerDay(
      supabase,
      service.business_id,
      customer.email,
      businessResult.data.timezone
    );

    if ("response" in submissionDayLimitResult) {
      return submissionDayLimitResult.response;
    }

    const appointmentId = crypto.randomUUID();
    const selectedAddonIds = new Set((payload.addonIds ?? []).filter((addonId) => typeof addonId === "string"));
    const selectedAddons = serviceModel.addons.filter((addon) => selectedAddonIds.has(addon.id));
    const customFieldResponses = buildCustomFieldResponses(serviceModel.customFields, payload.customFieldResponses ?? {});
    const missingCustomField = customFieldResponses.find((field) => field.isRequired && !field.value.trim());

    if (missingCustomField) {
      return NextResponse.json({ error: "Invalid booking payload." }, { status: 400 });
    }

    const addonsAmount = selectedAddons.reduce((total, addon) => total + addon.price, 0);
    const depositAmount = service.deposit_amount * payload.partySize;
    const totalAmount = (service.price_amount * payload.partySize) + addonsAmount;

    if (payload.paymentMethod === "card") {
      const accessToken = paymentSettingsResult.data?.mercadopago_access_token?.trim();

      if (!accessToken) {
        return NextResponse.json({ error: "Mercado Pago no está disponible en este momento." }, { status: 409 });
      }

      const checkoutAmount = depositAmount > 0 ? depositAmount : totalAmount;
      const preference = await createMercadoPagoPreference({
        accessToken,
        amount: checkoutAmount,
        appointmentId,
        customer,
        origin: getMercadoPagoPublicOrigin(request.nextUrl.origin),
        serviceName: service.name
      });
      const customerId = await upsertCustomer(
        supabase,
        service.business_id,
        customer,
        startsAt
      );
      const { error: appointmentError } = await supabase
        .from("appointments")
        .insert({
          id: appointmentId,
          business_id: service.business_id,
          customer_id: customerId,
          service_id: service.id,
          employee_id: payload.employeeId,
          source: "public",
          status: "pending",
          appointment_status: "scheduled",
          payment_status: "pending",
          starts_at: startsAt,
          ends_at: endsAt,
          party_size: payload.partySize,
          unit_price_amount: service.price_amount,
          total_amount: totalAmount,
          deposit_amount: depositAmount,
          selected_payment_method: payload.paymentMethod,
          customer_name_snapshot: customer.fullName,
          customer_email_snapshot: customer.email,
          customer_phone_snapshot: customer.phone,
          custom_field_responses: customFieldResponses,
          notes: ""
        });

      if (appointmentError) {
        const limitMessage = getPlanLimitMessage(appointmentError);
        return NextResponse.json({ error: limitMessage ?? "Unable to create the booking." }, { status: limitMessage ? 402 : 500 });
      }

      await insertAppointmentAddons(supabase, appointmentId, selectedAddons);

      return NextResponse.json({
        appointmentId,
        checkoutUrl: preference.checkoutUrl
      });
    }

    const customerId = await upsertCustomer(
      supabase,
      service.business_id,
      customer,
      startsAt
    );
    const { data: appointment, error: appointmentError } = await supabase
      .from("appointments")
      .insert({
        id: appointmentId,
        business_id: service.business_id,
        customer_id: customerId,
        service_id: service.id,
        employee_id: payload.employeeId,
        source: "public",
        status: "pending",
        appointment_status: "scheduled",
        payment_status: "pending",
        starts_at: startsAt,
        ends_at: endsAt,
        party_size: payload.partySize,
        unit_price_amount: service.price_amount,
        total_amount: totalAmount,
        deposit_amount: depositAmount,
        selected_payment_method: payload.paymentMethod,
        customer_name_snapshot: customer.fullName,
        customer_email_snapshot: customer.email,
        customer_phone_snapshot: customer.phone,
        custom_field_responses: customFieldResponses,
        notes: ""
      })
      .select("id")
      .single();

    if (appointmentError || !appointment) {
      const limitMessage = getPlanLimitMessage(appointmentError);
      return NextResponse.json({ error: limitMessage ?? "Unable to create the booking." }, { status: limitMessage ? 402 : 500 });
    }

    await insertAppointmentAddons(supabase, appointment.id, selectedAddons);
    await sendBookingCreatedEmails({ appointmentId: appointment.id });

    return NextResponse.json({
      appointmentId: appointment.id
    });
  } catch (error) {
    return createApiErrorResponse(error, {
      code: "BOOKING_CREATE_FAILED",
      fallbackMessage: "Unable to create the booking.",
      status: 500
    });
  }
}

async function resolvePublicBookingService({
  businessKey,
  requirePublic,
  serviceKey,
  supabase
}: {
  businessKey: string;
  requirePublic: boolean;
  serviceKey: string;
  supabase: ReturnType<typeof getSupabaseAdminClient>;
}) {
  const selectColumns = "id, public_slug, business_id, name, description, price_amount, deposit_amount, duration_minutes, capacity, reservation_lead_minutes, cancellation_lead_minutes, payment_mode, is_public, is_active, hide_price_publicly, inherit_employee_hours, custom_fields";

  if (businessKey) {
    const { data: business, error: businessError } = await supabase
      .from("businesses")
      .select("id")
      .eq(isUuid(businessKey) ? "id" : "public_slug", businessKey)
      .limit(1)
      .maybeSingle();

    if (businessError || !business) {
      return { data: null, error: businessError };
    }

    let query = supabase
      .from("services")
      .select(selectColumns)
      .eq("business_id", business.id)
      .eq(isUuid(serviceKey) ? "id" : "public_slug", serviceKey);

    if (requirePublic) {
      query = query.eq("is_active", true).eq("is_public", true);
    }

    return query.limit(1).maybeSingle();
  }

  if (!isUuid(serviceKey)) {
    return { data: null, error: null };
  }

  let query = supabase
    .from("services")
    .select(selectColumns)
    .eq("id", serviceKey);

  if (requirePublic) {
    query = query.eq("is_active", true).eq("is_public", true);
  }

  return query.limit(1).maybeSingle();
}

async function upsertCustomer(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  businessId: string,
  customer: {
    email: string;
    fullName: string;
    phone: string;
  },
  lastBookedAt: string
) {
  const email = customer.email.trim().toLowerCase();
  const phone = customer.phone.trim();
  const { data: existingCustomer } = await supabase
    .from("customers")
    .select("id")
    .eq("business_id", businessId)
    .eq("email", email)
    .limit(1)
    .maybeSingle();

  if (existingCustomer?.id) {
    await supabase
      .from("customers")
      .update({
        full_name: customer.fullName.trim(),
        phone,
        last_booked_at: lastBookedAt
      })
      .eq("id", existingCustomer.id);

    return existingCustomer.id;
  }

  const { data, error } = await supabase
    .from("customers")
    .insert({
      business_id: businessId,
      full_name: customer.fullName.trim(),
      email,
      phone,
      notes: "",
      last_booked_at: lastBookedAt
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error("Unable to create the customer.");
  }

  return data.id;
}

async function insertAppointmentAddons(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  appointmentId: string,
  addons: ServiceAddon[]
) {
  if (addons.length === 0) {
    return;
  }

  const { error } = await supabase
    .from("appointment_addons")
    .insert(addons.map((addon) => ({
      appointment_id: appointmentId,
      service_addon_id: addon.id,
      name_snapshot: addon.name,
      price_amount_snapshot: addon.price
    })));

  if (error) {
    throw new Error("Unable to save booking add-ons.");
  }
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function mapPaymentMethodToOption(paymentMethod: Exclude<PaymentMethod, "mixed">) {
  if (paymentMethod === "card") {
    return "mercadoPago";
  }

  return paymentMethod;
}

async function getMonthlyAppointmentLimitStatus(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  businessId: string,
  subscriptionTier: string,
  slot?: { date: string; timeZone: string }
) {
  let currentTier: string;

  try {
    currentTier = await reconcileExpiredReferralTierForBusiness({ businessId, subscriptionTier, supabase });
  } catch {
    return {
      response: NextResponse.json({ error: "Unable to validate referral access." }, { status: 500 })
    };
  }

  const limit = currentTier === "free" ? freePlanLimits.monthlyAppointments : currentTier === "pro" ? 150 : null;
  if (!slot || !limit) {
    return { canBook: true, currentTier };
  }

  const firstDay = slot.date.slice(0, 7) + "-01";
  const nextMonth = new Date(firstDay + "T00:00:00Z");
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const start = buildIsoInTimeZone(firstDay, "00:00", slot.timeZone);
  const end = buildIsoInTimeZone(nextMonth.toISOString().slice(0, 10), "00:00", slot.timeZone);
  const { count, error } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("source", "public")
    .neq("status", "cancelled")
    .neq("appointment_status", "cancelled")
    .neq("appointment_status", "rescheduled")
    .gte("starts_at", start)
    .lt("starts_at", end);

  if (error) {
    return {
      response: NextResponse.json({ error: "Unable to validate booking limits." }, { status: 500 })
    };
  }

  if ((count ?? 0) >= limit) {
    if (currentTier === "free" && firstDay.slice(0, 7) === formatDateForTimeZone(new Date().toISOString(), slot.timeZone).slice(0, 7)) {
      await notifyPlanLimitReached({ businessId, limit: "monthlyAppointments" });
    }

    return {
      response: NextResponse.json(
        { error: "Este negocio completó las reservas online de ese mes. Elegí otro mes." },
        { status: 402 }
      )
    };
  }

  return { canBook: true, currentTier };
}

const customerDailyBookingLimit = 3;

async function enforceCustomerBookingLimitForSelectedDate(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  businessId: string,
  customerEmail: string,
  date: string,
  timeZone: string
) {
  const dayStart = buildIsoInTimeZone(date, "00:00", timeZone);
  const dayEnd = buildIsoInTimeZone(addDaysToDateKey(date, 1), "00:00", timeZone);
  const { count, error } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .ilike("customer_email_snapshot", customerEmail)
    .neq("appointment_status", "cancelled")
    .neq("appointment_status", "rescheduled")
    .gte("starts_at", dayStart)
    .lt("starts_at", dayEnd);

  if (error) {
    return {
      response: NextResponse.json({ error: "Unable to validate existing bookings." }, { status: 500 })
    };
  }

  if ((count ?? 0) >= customerDailyBookingLimit) {
    return {
      response: NextResponse.json(
        { error: `Ya tenés ${customerDailyBookingLimit} reservas para este día. Elegí otra fecha para sacar un nuevo turno.` },
        { status: 409 }
      )
    };
  }

  return { canBook: true };
}

async function enforceCustomerBookingSubmissionLimitPerDay(
  supabase: ReturnType<typeof getSupabaseAdminClient>,
  businessId: string,
  customerEmail: string,
  timeZone: string
) {
  const today = formatDateForTimeZone(new Date().toISOString(), timeZone);
  const dayStart = buildIsoInTimeZone(today, "00:00", timeZone);
  const dayEnd = buildIsoInTimeZone(addDaysToDateKey(today, 1), "00:00", timeZone);
  const { count, error } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .ilike("customer_email_snapshot", customerEmail)
    .neq("appointment_status", "cancelled")
    .neq("appointment_status", "rescheduled")
    .gte("created_at", dayStart)
    .lt("created_at", dayEnd);

  if (error) {
    return {
      response: NextResponse.json({ error: "Unable to validate existing bookings." }, { status: 500 })
    };
  }

  if ((count ?? 0) >= customerDailyBookingLimit) {
    return {
      response: NextResponse.json(
        { error: `Ya hiciste ${customerDailyBookingLimit} reservas hoy. Podés volver a reservar mañana.` },
        { status: 409 }
      )
    };
  }

  return { canBook: true };
}

function addDaysToDateKey(date: string, days: number) {
  const nextDate = new Date(`${date}T12:00:00`);
  nextDate.setDate(nextDate.getDate() + days);

  return nextDate.toISOString().slice(0, 10);
}
