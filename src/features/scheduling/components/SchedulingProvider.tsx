"use client";

import { saveSpecialAvailability as saveSpecialAvailabilityRequest, deleteSpecialAvailability as deleteSpecialAvailabilityRequest } from "@/lib/networking/endpoints/scheduling";
import type { SpecialAvailability } from "@/features/scheduling/types";

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";

import type { SubscriptionStatusResult } from "@/lib/networking/endpoints/subscription";
import { ToastMessage } from "@/components/ui/Toast";
import { shouldRepairWorkspaceAfterSnapshotError } from "@/features/auth/auth-bootstrap";
import { getSubscriptionActivationFeedback, getSubscriptionVerificationFeedback } from "@/features/scheduling/subscription-feedback";
import { useCatalogOnboarding } from "@/features/scheduling/components/useCatalogOnboarding";
import type { OnboardingStep } from "@/lib/networking/onboarding-status";
import { useAuth } from "@/features/auth/components/AuthProvider";
import { getPricedMessages } from "@/features/scheduling/subscription-pricing";
import type { SubscriptionPrices } from "@/lib/subscription-plans";
import { messages, Messages } from "@/features/scheduling/i18n/messages";
import { getWorkspaceLoadMode, shouldShowWorkspaceLoading, withWorkspaceLoadTimeout } from "@/features/scheduling/scheduling-workspace-cache";
import { bootstrapWorkspace } from "@/lib/networking/endpoints/auth";
import {
  Appointment,
  BusinessDayBlock,
  BusinessPaymentSettings,
  BusinessProfile,
  CalendarMode,
  DashboardMetric,
  Employee,
  Locale,
  Profile,
  Service,
  SubscriptionTier,
  ThemeId
} from "@/features/scheduling/types";
import {
  archiveEmployee as archiveEmployeeRequest,
  archiveService as archiveServiceRequest,
  createDashboardAppointment,
  deleteProSubscription as deleteProSubscriptionRequest,
  deleteAppointment as deleteAppointmentRequest,
  deleteBusinessDayBlock as deleteBusinessDayBlockRequest,
  deleteEmployee as deleteEmployeeRequest,
  deleteService as deleteServiceRequest,
  isRecoverableWorkspaceLoadError,
  getSchedulingSnapshotScopeConfig,
  loadSchedulingSnapshot,
  SchedulingSnapshotScope,
  markAppointmentNoShow as markAppointmentNoShowRequest,
  markAppointmentPaid as markAppointmentPaidRequest,
  rescheduleAppointment as rescheduleAppointmentRequest,
  refreshWorkspaceSubscription as refreshWorkspaceSubscriptionRequest,
  saveEmployee as saveEmployeeRequest,
  saveBusinessProfile as saveBusinessProfileRequest,
  saveBusinessDayBlock as saveBusinessDayBlockRequest,
  saveProfileAvatar as saveProfileAvatarRequest,
  savePaymentSettings as savePaymentSettingsRequest,
  saveService as saveServiceRequest,
  startProSubscription as startProSubscriptionRequest,
  unarchiveEmployee as unarchiveEmployeeRequest,
  unarchiveService as unarchiveServiceRequest,
  updateEmployeeVisibility as updateEmployeeVisibilityRequest,
  updateSchedulingPreferences,
} from "@/lib/networking/endpoints/scheduling";
import { getPayloadErrorMessage } from "@/lib/networking/response-errors";
import { getEffectiveSubscriptionTier } from "@/lib/referral-rules";
import { activateReferralProgram as activateReferralProgramRequest, activateReferralReward as activateReferralRewardRequest } from "@/lib/networking/endpoints/referrals";
import type { ReferralSummary } from "@/features/scheduling/types";
import { SubscriptionPurchase } from "@/lib/networking/endpoints/subscription";
import { trackGoogleEvent } from "@/lib/analytics/ga";
import { trackMetaEvent, trackMetaEventOnce } from "@/lib/analytics/meta";

type SchedulingContextValue = {
  appointments: Appointment[];
  businessDayBlocks: BusinessDayBlock[];
  dashboardMetrics: DashboardMetric[];
  employees: Employee[];
  focusedDate: string;
  isFetching: boolean;
  isLoading: boolean;
  onboardingStep: OnboardingStep | null;
  recordCatalogOpening: () => Promise<void>;
  loadError: string | null;
  messages: Messages;
  paymentSettings: BusinessPaymentSettings;
  profile: Profile;
  services: Service[];
  themeOptions: ThemeId[];
  calendarMode: CalendarMode;
  dismissToast: (toastId: string) => void;
  employeeQuery: string;
  locale: Locale;
  businessId: string | null;
  saveEmployee: (employee: Employee) => Promise<boolean>;
  saveBusinessProfile: (profile: BusinessProfile) => Promise<boolean>;
  saveProfileAvatar: (avatarUrl: string) => Promise<boolean>;
  savePaymentSettings: (settings: BusinessPaymentSettings) => Promise<boolean>;
  saveService: (service: Service) => Promise<boolean>;
  saveSpecialAvailability: (opening: SpecialAvailability) => Promise<boolean>;
  deleteSpecialAvailability: (openingId: string) => Promise<boolean>;
  saveBusinessDayBlock: (dayBlock: BusinessDayBlock) => Promise<boolean>;
  selectedEmployeeIds: string[];
  setCalendarMode: (mode: CalendarMode) => void;
  setEmployeeQuery: (query: string) => void;
  setFocusedDate: (date: string) => void;
  setLocale: (locale: Locale) => Promise<boolean>;
  startProSubscription: (plan?: "pro" | "unlimited") => Promise<{ checkoutUrl: string; purchase: SubscriptionPurchase | null; subscriptionTier: SubscriptionTier } | null>;
  cancelProSubscription: () => Promise<boolean>;
  refreshWorkspaceSubscription: (preapprovalId?: string) => Promise<SubscriptionStatusResult | null>;
  activateReferralProgram: () => Promise<boolean>;
  activateReferralReward: () => Promise<ReferralSummary | null>;
  setTheme: (theme: ThemeId) => Promise<boolean>;
  showToast: (toast: Omit<ToastMessage, "id">) => void;
  theme: ThemeId;
  toggleEmployee: (employeeId: string) => void;
  toasts: ToastMessage[];
  createAppointment: (appointment: Appointment, addonIds?: string[]) => Promise<boolean>;
  deleteAppointment: (appointmentId: string, cancellationReason: string) => Promise<boolean>;
  markAppointmentNoShow: (appointmentId: string) => Promise<boolean>;
  markAppointmentPaid: (appointmentId: string, amount?: number, paymentNote?: string) => Promise<boolean>;
  rescheduleAppointment: (appointmentId: string, date: string, employeeId: string, startTime: string, endTime: string) => Promise<boolean>;
  archiveEmployee: (employeeId: string) => Promise<boolean>;
  archiveService: (serviceId: string) => Promise<boolean>;
  deleteEmployee: (employeeId: string) => Promise<boolean>;
  deleteService: (serviceId: string) => Promise<boolean>;
  deleteBusinessDayBlock: (dayBlockId: string) => Promise<boolean>;
  unarchiveEmployee: (employeeId: string) => Promise<boolean>;
  unarchiveService: (serviceId: string) => Promise<boolean>;
  updateEmployeeVisibility: (employeeId: string, isVisible: boolean) => Promise<boolean>;
};

const SchedulingContext = createContext<SchedulingContextValue | null>(null);

const emptyProfile: Profile = {
  firstName: "",
  lastName: "",
  email: "",
  subscriptionTier: "free",
  subscriptionAccessSource: "free",
  referralSummary: {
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
  },
  businessName: "",
  businessSlug: "",
  address: "",
  publicDescription: "",
  publicLogoUrl: "",
  publicOpeningHours: "",
  avatarUrl: ""
};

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

function getTodayDateValue() {
  return new Date().toISOString().slice(0, 10);
}

export function SchedulingProvider({ children, subscriptionPrices }: { children: ReactNode; subscriptionPrices: SubscriptionPrices }) {
  const toastCounter = useRef(1);
  const didAttemptWorkspaceRepair = useRef(false);
  const didTrackPremiumStarted = useRef(false);
  const trackedPurchasePaymentIds = useRef(new Set<string>());
  const latestHydrateRequestId = useRef(0);
  const loadedSnapshotUserIdRef = useRef<string | null>(null);
  const loadedSnapshotScopesRef = useRef<Set<SchedulingSnapshotScope>>(new Set());
  const { status: authStatus, userId: authUserId } = useAuth();
  const pathname = usePathname();
  const snapshotScope = useMemo(() => getSchedulingSnapshotScope(pathname), [pathname]);
  const [businessId, setBusinessId] = useState<string | null>(null);
  const [locale, setLocaleState] = useState<Locale>("es");
  const [theme, setThemeState] = useState<ThemeId>("coral");
  const [calendarMode, setCalendarMode] = useState<CalendarMode>("month");
  const [focusedDate, setFocusedDate] = useState(() => getTodayDateValue());
  const [employeeQuery, setEmployeeQuery] = useState("");
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [employeeList, setEmployeeList] = useState<Employee[]>([]);
  const [profileState, setProfileState] = useState<Profile>(emptyProfile);
  const [appointmentList, setAppointmentList] = useState<Appointment[]>([]);
  const [businessDayBlockList, setBusinessDayBlockList] = useState<BusinessDayBlock[]>([]);
  const [serviceList, setServiceList] = useState<Service[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<BusinessPaymentSettings>(emptyPaymentSettings);
  const [themeOptions, setThemeOptions] = useState<ThemeId[]>(["coral", "blue", "sage"]);
  const [dashboardMetrics, setDashboardMetrics] = useState<SchedulingContextValue["dashboardMetrics"]>([]);
  const [isFetching, setIsFetching] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadedSnapshotUserId, setLoadedSnapshotUserId] = useState<string | null>(null);
  const [loadedSnapshotScopes, setLoadedSnapshotScopes] = useState<SchedulingSnapshotScope[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const copy = useMemo(() => getPricedMessages(messages[locale], subscriptionPrices, locale), [locale, subscriptionPrices]);
  const workspaceLoadMode = getWorkspaceLoadMode({
    authStatus,
    cachedScopes: loadedSnapshotScopes,
    cachedUserId: loadedSnapshotUserId,
    currentUserId: authUserId,
    requestedScope: snapshotScope
  });
  const isSnapshotScopePending = workspaceLoadMode === "initial";
  const isWorkspaceLoading = shouldShowWorkspaceLoading({
    hasLoadError: Boolean(loadError),
    isLoading,
    isSnapshotScopePending
  });
  const [onboardingRevision, setOnboardingRevision] = useState(0);
  const { step: onboardingStep, recordCatalogOpening } = useCatalogOnboarding(
    businessId, authUserId, onboardingRevision
  );

  function clearWorkspace() {
    didAttemptWorkspaceRepair.current = false;
    didTrackPremiumStarted.current = false;
    trackedPurchasePaymentIds.current = new Set();
    latestHydrateRequestId.current += 1;
    loadedSnapshotUserIdRef.current = null;
    loadedSnapshotScopesRef.current = new Set();
    setBusinessId(null);
    setLocaleState("es");
    setThemeState("coral");
    setFocusedDate(getTodayDateValue());
    setEmployeeQuery("");
    setSelectedEmployeeIds([]);
    setEmployeeList([]);
    setProfileState(emptyProfile);
    setAppointmentList([]);
    setBusinessDayBlockList([]);
    setServiceList([]);
    setPaymentSettings(emptyPaymentSettings);
    setDashboardMetrics([]);
    setLoadError(null);
    setIsFetching(false);
    setIsLoading(false);
    setLoadedSnapshotUserId(null);
    setLoadedSnapshotScopes([]);
  }

  function markSnapshotScopeLoaded(scope: SchedulingSnapshotScope) {
    if (loadedSnapshotScopesRef.current.has(scope)) {
      return;
    }

    loadedSnapshotScopesRef.current = new Set([...loadedSnapshotScopesRef.current, scope]);
    setLoadedSnapshotScopes(Array.from(loadedSnapshotScopesRef.current));
  }

  const loadSchedulingSnapshotWithRepair = useCallback(async () => {
    try {
      return await loadSchedulingSnapshot({ scope: snapshotScope });
    } catch (error) {
      const shouldRepairWorkspace = shouldRepairWorkspaceAfterSnapshotError({
        didAttemptWorkspaceRepair: didAttemptWorkspaceRepair.current,
        isRecoverableLoadError: isRecoverableWorkspaceLoadError(error)
      });

      if (!shouldRepairWorkspace) {
        throw error;
      }

      didAttemptWorkspaceRepair.current = true;
      try {
        const bootstrapResult = await bootstrapWorkspace();

        if (bootstrapResult.businessCreated) {
          trackGoogleEvent("business_created");
          trackMetaEvent("BusinessCreated");
        }
      } catch {
        throw new Error("No pudimos cargar tu espacio. Refrescá la página o volvé a iniciar sesión.");
      }

      return loadSchedulingSnapshot({ scope: snapshotScope });
    }
  }, [snapshotScope]);

  const hydrateWorkspace = useCallback(async (options: { preserveFocusedDate?: boolean } = {}) => {
    if (!authUserId) {
      return false;
    }

    const requestId = latestHydrateRequestId.current + 1;
    latestHydrateRequestId.current = requestId;

    try {
      const snapshot = await withWorkspaceLoadTimeout(loadSchedulingSnapshotWithRepair());

      if (requestId !== latestHydrateRequestId.current || loadedSnapshotUserIdRef.current !== authUserId) {
        return false;
      }

      const scopeConfig = getSchedulingSnapshotScopeConfig(snapshotScope);
      setBusinessId(snapshot.businessId);
      setLocaleState(snapshot.locale);
      setThemeState(snapshot.theme);
      setThemeOptions(snapshot.themeOptions);
      if (!options.preserveFocusedDate) {
        setFocusedDate(snapshot.focusedDate);
      }
      setProfileState(snapshot.profile);

      if (scopeConfig.includeEmployees) {
        setEmployeeList(snapshot.employees);
        setSelectedEmployeeIds((current) => (
          current.length > 0
            ? current.filter((employeeId) => snapshot.employees.some((employee) => employee.id === employeeId && !employee.isArchived))
            : snapshot.employees.filter((employee) => !employee.isArchived).map((employee) => employee.id)
        ));
      }

      if (scopeConfig.includeAppointments) {
        setAppointmentList(snapshot.appointments);
      }

      if (scopeConfig.includeBusinessDayBlocks) {
        setBusinessDayBlockList(snapshot.businessDayBlocks);
      }

      if (scopeConfig.includeServices) {
        setServiceList(snapshot.services);
      }

      if (scopeConfig.includePaymentSettings) {
        setPaymentSettings(snapshot.paymentSettings);
      }

      if (scopeConfig.includeAppointments && scopeConfig.includeEmployees) {
        setDashboardMetrics(snapshot.dashboardMetrics);
      }

      setLoadError(null);
      markSnapshotScopeLoaded(snapshotScope);
      return true;
    } catch (error) {
      if (requestId !== latestHydrateRequestId.current || loadedSnapshotUserIdRef.current !== authUserId) {
        return false;
      }

      setLoadError(getWorkspaceLoadErrorMessage(error));
      return false;
    }
  }, [authUserId, loadSchedulingSnapshotWithRepair, snapshotScope]);

  useEffect(() => {
    let isActive = true;
    const loadTimer = window.setTimeout(() => {
      if (authStatus !== "authenticated" || !authUserId) {
        if (authStatus !== "loading" && authStatus !== "bootstrapping") {
          clearWorkspace();
        }
        return;
      }

      if (loadedSnapshotUserIdRef.current !== authUserId) {
        clearWorkspace();
        loadedSnapshotUserIdRef.current = authUserId;
        setLoadedSnapshotUserId(authUserId);
      }

      const loadMode = getWorkspaceLoadMode({
        authStatus,
        cachedScopes: Array.from(loadedSnapshotScopesRef.current),
        cachedUserId: loadedSnapshotUserIdRef.current,
        currentUserId: authUserId,
        requestedScope: snapshotScope
      });

      setIsLoading(loadMode === "initial");
      setIsFetching(loadMode === "refresh");
      setLoadError(null);

      void hydrateWorkspace().then((didLoad) => {
        if (!isActive || loadedSnapshotUserIdRef.current !== authUserId) {
          return;
        }

        setIsLoading(false);
        setIsFetching(false);
      });
    }, 0);

    return () => {
      isActive = false;
      window.clearTimeout(loadTimer);
    };
  }, [authStatus, authUserId, hydrateWorkspace, snapshotScope]);

  const showToast = useCallback((toast: Omit<ToastMessage, "id">) => {
    const toastId = `toast-${toastCounter.current}`;
    toastCounter.current += 1;
    setToasts((current) => [{ id: toastId, ...toast }, ...current].slice(0, 3));
  }, []);

  function dismissToast(toastId: string) {
    setToasts((current) => current.filter((toast) => toast.id !== toastId));
  }

  function toggleEmployee(employeeId: string) {
    setSelectedEmployeeIds((current) => {
      if (current.includes(employeeId)) {
        return current.length === 1 ? current : current.filter((id) => id !== employeeId);
      }

      return [...current, employeeId];
    });
  }

  async function saveService(service: Service) {
    if (!businessId) {
      return false;
    }

    const isNewService = !serviceList.some((item) => item.id === service.id);
    const didSave = await runMutation(
      () => saveServiceRequest(businessId, service),
      copy.toast.serviceSaved
    );

    if (didSave && isNewService) {
      trackGoogleEvent("service_created");
      trackMetaEvent("ServiceCreated");
    }

    return didSave;
  }

  async function deleteService(serviceId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => deleteServiceRequest(businessId, serviceId),
      copy.toast.serviceDeleted,
      "Unable to delete the service."
    );
  }

  async function archiveService(serviceId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => archiveServiceRequest(businessId, serviceId),
      copy.toast.serviceArchived,
      "Unable to archive the service."
    );
  }

  async function unarchiveService(serviceId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => unarchiveServiceRequest(businessId, serviceId),
      copy.toast.serviceUnarchived,
      "Unable to unarchive the service."
    );
  }

  async function deleteAppointment(appointmentId: string, cancellationReason: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => deleteAppointmentRequest(businessId, appointmentId, cancellationReason),
      copy.toast.appointmentDeleted,
      "Unable to delete the appointment."
    );
  }

  async function saveSpecialAvailability(opening: SpecialAvailability) {
    if (!businessId) return false;
    return runMutation(() => saveSpecialAvailabilityRequest(businessId, opening), copy.calendar.exceptional.saved, "Unable to save exceptional availability.");
  }

  async function deleteSpecialAvailability(openingId: string) {
    if (!businessId) return false;
    return runMutation(() => deleteSpecialAvailabilityRequest(businessId, openingId), copy.calendar.exceptional.deleted, "Unable to delete exceptional availability.");
  }

  async function saveBusinessDayBlock(dayBlock: BusinessDayBlock) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => saveBusinessDayBlockRequest(businessId, dayBlock),
      copy.toast.businessDayBlockSaved,
      "Unable to save the blocked day."
    );
  }

  async function deleteBusinessDayBlock(dayBlockId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => deleteBusinessDayBlockRequest(businessId, dayBlockId),
      copy.toast.businessDayBlockDeleted,
      "Unable to delete the blocked day."
    );
  }

  async function saveEmployee(employee: Employee) {
    if (!businessId) {
      return false;
    }

    const isNewEmployee = !employeeList.some((item) => item.id === employee.id);
    const didSave = await runMutation(
      () => saveEmployeeRequest(businessId, employee),
      copy.toast.employeeSaved
    );

    if (didSave && isNewEmployee) {
      trackGoogleEvent("staff_created");
      trackMetaEvent("StaffCreated");
    }

    return didSave;
  }

  async function deleteEmployee(employeeId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => deleteEmployeeRequest(businessId, employeeId),
      copy.toast.employeeDeleted,
      "Unable to delete the employee."
    );
  }

  async function archiveEmployee(employeeId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => archiveEmployeeRequest(businessId, employeeId),
      copy.toast.employeeArchived,
      "Unable to archive the employee."
    );
  }

  async function unarchiveEmployee(employeeId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => unarchiveEmployeeRequest(businessId, employeeId),
      copy.toast.employeeUnarchived,
      "Unable to unarchive the employee."
    );
  }

  async function updateEmployeeVisibility(employeeId: string, isVisible: boolean) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => updateEmployeeVisibilityRequest(businessId, employeeId, isVisible),
      copy.toast.employeeVisibilityUpdated,
      "Unable to update the employee visibility."
    );
  }

  async function savePaymentSettings(settings: BusinessPaymentSettings) {
    if (!businessId) {
      return false;
    }

    try {
      const savedSettings = await savePaymentSettingsRequest(businessId, settings);
      setPaymentSettings(savedSettings);
      showToast({ tone: "success", title: copy.adminPaymentMethods.paymentDataSaved });
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: copy.toast.error,
        description: getErrorMessage(error, "Unable to save payment settings.")
      });
      return false;
    }
  }

  async function saveBusinessProfile(profile: BusinessProfile) {
    if (!businessId) {
      return false;
    }

    try {
      const savedProfile = await saveBusinessProfileRequest(businessId, profile);
      setProfileState((current) => ({
        ...current,
        businessName: savedProfile.name,
        businessSlug: savedProfile.publicSlug,
        address: savedProfile.address,
        publicDescription: savedProfile.publicDescription,
        publicLogoUrl: savedProfile.publicLogoUrl,
        publicOpeningHours: savedProfile.publicOpeningHours
      }));
      showToast({ tone: "success", title: copy.profile.businessSavedToast });
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: copy.toast.error,
        description: getErrorMessage(error, "Unable to save business profile.")
      });
      return false;
    }
  }

  async function saveProfileAvatar(avatarUrl: string) {
    if (!businessId) {
      return false;
    }

    try {
      const savedAvatarUrl = await saveProfileAvatarRequest(businessId, avatarUrl);
      setProfileState((current) => ({
        ...current,
        avatarUrl: savedAvatarUrl
      }));
      showToast({ tone: "success", title: copy.profile.avatarSavedToast });
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: copy.toast.error,
        description: getErrorMessage(error, "Unable to save profile image.")
      });
      return false;
    }
  }

  async function startProSubscription(plan: "pro" | "unlimited" = "pro") {
    if (!businessId) {
      return null;
    }

    try {
      const result = await startProSubscriptionRequest(businessId, plan);

      if (result.subscriptionTier !== "free") {
        trackPremiumStartedOnce(profileState.subscriptionTier);
        trackSubscriptionPurchaseOnce(result.purchase);

        const didRefresh = await hydrateWorkspace();

        if (didRefresh) {
          showToast({
            tone: "success",
            ...getSubscriptionActivationFeedback(copy, result.subscriptionTier)
          });
        }
      } else if (result.checkoutUrl) {
        trackMetaEvent("InitiateCheckout", {
          content_name: "Premium"
        });
      }

      return result;
    } catch (error) {
      showToast({
        tone: "error",
        title: "Subscription update failed",
        description: getErrorMessage(error, "Unable to start the subscription.")
      });
      return null;
    }
  }

  async function cancelProSubscription() {
    if (!businessId) {
      return false;
    }

    try {
      await deleteProSubscriptionRequest(businessId);
      const didRefresh = await hydrateWorkspace({ preserveFocusedDate: true });

      if (!didRefresh) {
        showToast({
          tone: "warning",
          title: copy.profile.unsubscribedToast,
          description: "La suscripción se canceló, pero la vista necesita refrescarse."
        });
        return true;
      }

      showToast({
        tone: "success",
        title: copy.profile.unsubscribedToast
      });
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: "Subscription update failed",
        description: getErrorMessage(error, "Unable to cancel the subscription.")
      });
      return false;
    }
  }

  async function refreshWorkspaceSubscription(preapprovalId?: string) {
    if (!businessId) {
      return null;
    }

    try {
      const result = await refreshWorkspaceSubscriptionRequest(businessId, preapprovalId);
      if (result.status === "verification_deferred") {
        const feedback = getSubscriptionVerificationFeedback(copy, result.verification);
        if (feedback) showToast({ tone: "warning", ...feedback });
        return result;
      }
      const wasPremium = profileState.subscriptionTier !== "free";
      const didRefresh = await hydrateWorkspace();

      if (!wasPremium && result.subscriptionTier !== "free") {
        trackPremiumStartedOnce(profileState.subscriptionTier);
      }
      trackSubscriptionPurchaseOnce(result.purchase);

      if (!didRefresh) {
        return result;
      }

      return result;
    } catch (error) {
      showToast({
        tone: "error",
        title: copy.profile.subscriptionVerificationErrorTitle,
        description: getErrorMessage(error, "Unable to verify the subscription.")
      });
      return null;
    }
  }

  async function activateReferralProgram() {
    try {
      const summary = await activateReferralProgramRequest();
      setProfileState((current) => ({
        ...current,
        referralSummary: summary,
        subscriptionAccessSource: summary.subscriptionAccessSource,
        subscriptionTier: getEffectiveSubscriptionTier(summary.subscriptionAccessSource, current.subscriptionTier, summary.subscriptionTier)
      }));
      showToast({
        tone: "success",
        title: copy.profile.referralsActivatedToast
      });
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: copy.toast.error,
        description: getErrorMessage(error, "No pudimos activar tu código de referidos.")
      });
      return false;
    }
  }

  async function activateReferralReward() {
    try {
      const summary = await activateReferralRewardRequest();
      setProfileState((current) => ({
        ...current,
        referralSummary: summary,
        subscriptionAccessSource: summary.subscriptionAccessSource,
        subscriptionTier: getEffectiveSubscriptionTier(summary.subscriptionAccessSource, current.subscriptionTier, summary.subscriptionTier)
      }));
      showToast({
        tone: "success",
        title: copy.profile.referralRewardActivatedToast
      });
      return summary;
    } catch (error) {
      showToast({
        tone: "error",
        title: copy.toast.error,
        description: getErrorMessage(error, "No pudimos activar INFINITY con referidos.")
      });
      return null;
    }
  }

  async function createAppointment(appointment: Appointment, addonIds: string[] = []) {
    if (!businessId) {
      return false;
    }

    const service = serviceList.find((item) => item.id === appointment.serviceId);

    if (!service) {
      showToast({
        tone: "error",
        title: "Appointment error",
        description: "The selected service was not found."
      });
      return false;
    }

    return runMutation(
      () => createDashboardAppointment({ addonIds, appointment, businessId, service }),
      copy.bookingFlow.reservationCreated,
      "No se puede crear en este momento."
    );
  }

  async function markAppointmentPaid(appointmentId: string, amount?: number, paymentNote?: string) {
    if (!businessId) {
      return false;
    }

    if (snapshotScope === "payments") {
      try {
        await markAppointmentPaidRequest(businessId, appointmentId, amount, paymentNote);
        showToast({ tone: "success", title: copy.toast.appointmentPaid });
        return true;
      } catch (error) {
        showToast({
          tone: "error",
          title: "Update failed",
          description: getErrorMessage(error, "Unable to mark the appointment as paid.")
        });
        return false;
      }
    }

    return runMutation(
      () => markAppointmentPaidRequest(businessId, appointmentId, amount, paymentNote),
      copy.toast.appointmentPaid,
      "Unable to mark the appointment as paid."
    );
  }

  async function markAppointmentNoShow(appointmentId: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => markAppointmentNoShowRequest(businessId, appointmentId),
      copy.toast.appointmentNoShow,
      "Unable to mark the appointment as no-show."
    );
  }

  async function rescheduleAppointment(appointmentId: string, date: string, employeeId: string, startTime: string, endTime: string) {
    if (!businessId) {
      return false;
    }

    return runMutation(
      () => rescheduleAppointmentRequest({ appointmentId, businessId, date, employeeId, endTime, startTime }),
      copy.toast.appointmentRescheduled,
      "Unable to reschedule the appointment."
    );
  }

  async function setLocale(localeValue: Locale) {
    if (!businessId) {
      return false;
    }

    try {
      await updateSchedulingPreferences({
        businessId,
        locale: localeValue
      });
      setLocaleState(localeValue);
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: "Preferences update failed",
        description: getErrorMessage(error, "Unable to update the language.")
      });
      return false;
    }
  }

  async function setTheme(themeValue: ThemeId) {
    if (!businessId) {
      return false;
    }

    try {
      await updateSchedulingPreferences({
        businessId,
        theme: themeValue
      });
      setThemeState(themeValue);
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: "Preferences update failed",
        description: getErrorMessage(error, "Unable to update the theme.")
      });
      return false;
    }
  }

  async function runMutation(
    action: () => Promise<void>,
    successTitle: string,
    fallbackMessage = "Unable to save changes."
  ) {
    try {
      await action();
      setOnboardingRevision((revision) => revision + 1);
      const didRefresh = await hydrateWorkspace();

      if (!didRefresh) {
        showToast({
          tone: "warning",
          title: successTitle,
          description: "The change was saved, but the view needs a refresh."
        });
        return true;
      }

      showToast({ tone: "success", title: successTitle });
      return true;
    } catch (error) {
      showToast({
        tone: "error",
        title: "Update failed",
        description: getErrorMessage(error, fallbackMessage)
      });
      return false;
    }
  }

  function trackPremiumStartedOnce(previousSubscriptionTier: SubscriptionTier) {
    if (didTrackPremiumStarted.current || previousSubscriptionTier !== "free") {
      return;
    }

    didTrackPremiumStarted.current = true;
    trackGoogleEvent("premium_started");
  }

  function trackSubscriptionPurchaseOnce(purchase: SubscriptionPurchase | null) {
    if (!purchase?.paymentId || trackedPurchasePaymentIds.current.has(purchase.paymentId)) {
      return;
    }

    trackedPurchasePaymentIds.current.add(purchase.paymentId);
    trackGoogleEvent("purchase", {
      currency: purchase.currency,
      transaction_id: purchase.paymentId,
      value: purchase.amount
    });
    trackMetaEventOnce("Purchase", `premium-${purchase.paymentId}`, {
      content_name: "Premium",
      currency: purchase.currency,
      payment_id: purchase.paymentId,
      value: purchase.amount
    });
  }

  return (
    <SchedulingContext.Provider
      value={{
        appointments: appointmentList,
        businessDayBlocks: businessDayBlockList,
        businessId,
        dashboardMetrics,
        cancelProSubscription,
        employees: employeeList,
        focusedDate,
        isFetching,
        isLoading: isWorkspaceLoading,
        onboardingStep,
        recordCatalogOpening,
        loadError,
        messages: copy,
        paymentSettings,
        profile: profileState,
        services: serviceList,
        themeOptions,
        calendarMode,
        dismissToast,
        employeeQuery,
        locale,
        saveBusinessProfile,
        saveSpecialAvailability,
        deleteSpecialAvailability,
        saveBusinessDayBlock,
        saveProfileAvatar,
        saveEmployee,
        savePaymentSettings,
        saveService,
        selectedEmployeeIds,
        setCalendarMode,
        setEmployeeQuery,
        setFocusedDate,
        setLocale,
        startProSubscription,
        refreshWorkspaceSubscription,
        setTheme,
        showToast,
        theme,
        toggleEmployee,
        toasts,
        createAppointment,
        archiveEmployee,
        activateReferralProgram,
        activateReferralReward,
        archiveService,
        deleteAppointment,
        deleteBusinessDayBlock,
        markAppointmentNoShow,
        markAppointmentPaid,
        rescheduleAppointment,
        deleteEmployee,
        deleteService,
        unarchiveEmployee,
        unarchiveService,
        updateEmployeeVisibility
      }}
    >
      {children}
    </SchedulingContext.Provider>
  );
}

export function useScheduling() {
  const context = useContext(SchedulingContext);

  if (!context) {
    throw new Error("useScheduling must be used within SchedulingProvider");
  }

  return context;
}

function getErrorMessage(error: unknown, fallbackMessage: string) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return getPayloadErrorMessage(error, fallbackMessage);
}

function getWorkspaceLoadErrorMessage(error: unknown) {
  if (isRecoverableWorkspaceLoadError(error)) {
    return "No pudimos cargar tu espacio. Refrescá la página o volvé a iniciar sesión.";
  }

  return getErrorMessage(error, "No pudimos cargar tu espacio. Intentá refrescar la página.");
}

function getSchedulingSnapshotScope(pathname: string): SchedulingSnapshotScope {
  if (pathname.startsWith("/mensajes")) {
    return "messages";
  }
  if (pathname.startsWith("/calendario")) {
    return "calendar";
  }

  if (pathname.startsWith("/servicios")) {
    return "services";
  }

  if (pathname.startsWith("/personal")) {
    return "personnel";
  }

  if (pathname.startsWith("/pagos")) {
    return "payments";
  }

  if (pathname.startsWith("/clientes")) {
    return "customers";
  }

  if (pathname.startsWith("/metodos-de-pago")) {
    return "paymentMethods";
  }

  if (pathname.startsWith("/nueva-reserva")) {
    return "booking";
  }

  if (pathname.startsWith("/estadisticas")) {
    return "statistics";
  }

  if (pathname.startsWith("/perfil")) {
    return "profile";
  }

  if (pathname.startsWith("/referidos")) {
    return "referrals";
  }

  return "dashboard";
}
