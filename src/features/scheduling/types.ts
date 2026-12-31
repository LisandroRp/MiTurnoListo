export type Locale = "es" | "en";
export type ThemeId = "coral" | "blue" | "sage";
export type CalendarMode = "day" | "week" | "month";
export type ViewId =
  | "home"
  | "calendar"
  | "services"
  | "personnel"
  | "customers"
  | "payments"
  | "newBooking"
  | "statistics"
  | "paymentMethods"
  | "referrals"
  | "suggestions"
  | "messages"
  | "profile";
export type PaymentMethod = "cash" | "card" | "transfer" | "mixed";
export type ToastTone = "success" | "warning" | "error";
export type BookingStep = "service" | "addons" | "employee" | "datetime" | "details" | "summary" | "success";
export type SubscriptionTier = "free" | "pro" | "unlimited";
export type SubscriptionAccessSource = "free" | "paid" | "referral" | "manual";

export type ReferralSummary = {
  subscriptionTier?: SubscriptionTier;
  subscriptionAccessSource: SubscriptionAccessSource;
  referralCode: string;
  referralLink: string;
  isProgramActive: boolean;
  registeredCount: number;
  premiumReferralCount: number;
  availableDays: number;
  availableRewardCount: number;
  availableMonths: number;
  usedMonths: number;
  activeDaysRemaining: number;
};

export type Employee = {
  id: string;
  name: string;
  role: string;
  description: string;
  imageUrl: string;
  color: string;
  initials: string;
  isVisible: boolean;
  isArchived: boolean;
  schedule: ServiceSchedule;
};

export type AppointmentStatus = "confirmed" | "pending" | "cancelled";
export type AppointmentLifecycleStatus = "scheduled" | "cancelled" | "rescheduled" | "no_show" | "completed";
export type AppointmentPaymentStatus = "pending" | "paid" | "refunded";
export type AppointmentSource = "public" | "dashboard" | "walk_in";

export type Appointment = {
  id: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customFieldResponses?: AppointmentCustomFieldResponse[];
  serviceId: string;
  employeeId: string;
  date: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  appointmentStatus: AppointmentLifecycleStatus;
  paymentStatus: AppointmentPaymentStatus;
  source: AppointmentSource;
  revenue: number;
  paymentNote?: string;
  createdAt?: string;
  paymentConfirmedAt?: string;
  paymentMethod: PaymentMethod;
  partySize: number;
};

export type TimeRange = {
  id: string;
  start: string;
  end: string;
};

export type ServiceSchedule = Record<string, TimeRange[]>;

export type SpecialAvailability = {
  id: string;
  serviceId: string;
  date: string;
  start: string;
  end: string;
  employeeIds: string[];
};

export type Service = {
  specialAvailability?: SpecialAvailability[];
  inheritEmployeeHours?: boolean;
  hidePricePublicly?: boolean;
  id: string;
  publicSlug: string;
  name: string;
  description: string;
  price: number;
  capacity: number;
  deposit: number;
  durationMinutes: number;
  paymentMethod: PaymentMethod;
  isVisible: boolean;
  isArchived: boolean;
  reservationLeadMinutes: number;
  cancellationLeadMinutes: number;
  schedule: ServiceSchedule;
  employeeIds: string[];
  addons: ServiceAddon[];
  customFields: ServiceCustomField[];
};

export type ServiceAddon = {
  id: string;
  name: string;
  price: number;
  isActive: boolean;
  sortOrder: number;
};

export type ServiceCustomField = {
  id: string;
  label: string;
  isRequired: boolean;
  sortOrder: number;
};

export type AppointmentCustomFieldResponse = ServiceCustomField & {
  value: string;
};

export type Profile = {
  firstName: string;
  lastName: string;
  email: string;
  subscriptionTier: SubscriptionTier;
  subscriptionAccessSource: SubscriptionAccessSource;
  referralSummary: ReferralSummary;
  businessName: string;
  businessSlug: string;
  timeZone?: string;
  address: string;
  publicDescription: string;
  publicLogoUrl: string;
  publicOpeningHours: string;
  avatarUrl: string;
};

export type BusinessProfile = {
  name: string;
  publicSlug: string;
  address: string;
  publicDescription: string;
  publicLogoUrl: string;
  publicOpeningHours: string;
};

export type MercadoPagoSettings = {
  accessToken: string;
  publicKey: string;
  isConfigured: boolean;
};

export type TransferPaymentSettings = {
  accountHolder: string;
  cbu: string;
  alias: string;
  receiptWhatsapp: string;
};

export type BusinessPaymentSettings = {
  mercadoPago: MercadoPagoSettings;
  transfers: TransferPaymentSettings;
};

export type BusinessDayBlock = {
  startTime?: string | null;
  endTime?: string | null;
  id: string;
  startsOn: string;
  endsOn: string;
  reason: string;
  employeeId?: string | null;
};

export type BookingCustomer = {
  fullName: string;
  phone: string;
  email: string;
};

export type Customer = {
  id: string;
  bookingCount: number;
  fullName: string;
  email: string;
  phone: string;
  lastBookedAt: string;
  lastServiceName: string;
  totalRevenue: number;
};

export type PaymentStatus = "pending" | "paid" | "cancelled" | "refunded";

export type PaymentRecord = {
  id: string;
  appointmentId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceName: string;
  employeeName: string;
  date: string;
  startTime: string;
  amount: number;
  method: PaymentMethod;
  status: PaymentStatus;
};

export type DashboardMetric = {
  id: string;
  labelKey: "collectedRevenue" | "pendingRevenue" | "bookedAppointments" | "cancelledAppointments";
  value: string;
  trendValue: number | null;
  trendFormat: "currency" | "count" | "current";
  trendTone: "success" | "danger" | "neutral";
  trendContextKey: "monthComparison" | "currentTeam";
};

export type ToastMessage = {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
};

export type CustomerBooking = {
  id: string;
  startsAt: string;
  endsAt: string;
  serviceName: string;
  employeeName: string;
  appointmentStatus: AppointmentLifecycleStatus;
  paymentStatus: AppointmentPaymentStatus;
  isUpcoming: boolean;
};

export type CustomerBookingsResponse = {
  data: CustomerBooking[];
  meta: { currentPage: number; perPage: number; total: number; timeZone: string };
};
