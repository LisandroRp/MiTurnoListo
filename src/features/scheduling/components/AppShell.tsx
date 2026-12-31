"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { FiBarChart2, FiCalendar, FiCreditCard, FiDollarSign, FiGift, FiGrid, FiHome, FiMenu, FiMessageSquare, FiPlusCircle, FiRefreshCw, FiUser, FiUserCheck, FiUsers } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";

import { BrandMark } from "@/components/composed/BrandMark";
import { WorkspaceLoadingState } from "@/components/composed/WorkspaceLoadingState";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ToastViewport } from "@/components/ui/Toast";
import { getSubscriptionActivationFeedback } from "@/features/scheduling/subscription-feedback";
import { useAuth } from "@/features/auth/components/AuthProvider";
import { DashboardSetupGuide } from "@/features/scheduling/components/DashboardSetupGuide";
import { FreePlanUsagePrompt } from "@/features/scheduling/components/FreePlanUsagePrompt";
import { NavigationItem, NavigationSidebar } from "@/features/scheduling/components/NavigationSidebar";
import { freePlanLimits, getMonthlyAppointmentUsage, hasReachedFreeMonthlyAppointmentLimit, isFreePlan } from "@/features/scheduling/plan-limits";
import { useScheduling } from "@/features/scheduling/components/SchedulingProvider";
import { setupCreationQuery, setupCreationValue } from "@/features/scheduling/components/useSetupCreation";
import { setupCatalogShareValue } from "@/lib/networking/onboarding-status";

type AppShellProps = {
  children: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const didReconcileSubscription = useRef(false);
  const didShowFreeLimitToast = useRef(false);
  const { logout, userId } = useAuth();
  const { appointments, businessId, dismissToast, onboardingStep, completeWhatsAppSetup, isLoading, loadError, messages, profile, refreshWorkspaceSubscription, showToast, theme, toasts } = useScheduling();
  const monthlyUsage = getMonthlyAppointmentUsage(appointments, new Date(), profile.timeZone);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const setupAction = searchParams.get(setupCreationQuery);
  const isWhatsAppSetup = pathname === "/mensajes" && setupAction === setupCatalogShareValue;
  useEffect(() => {
    if (!isWhatsAppSetup || isLoading || loadError || !profile.businessSlug || onboardingStep !== "catalog") return;
    void completeWhatsAppSetup().catch(() => {
      showToast({ tone: "error", title: messages.setupGuide.catalogCompletionError });
    });
  }, [isWhatsAppSetup, isLoading, loadError, profile.businessSlug, onboardingStep, completeWhatsAppSetup, messages.setupGuide.catalogCompletionError, showToast]);

  const isSetupFlow = isWhatsAppSetup || ((pathname === "/personal" || pathname === "/servicios") && setupAction === setupCreationValue) ||
    (pathname === "/servicios" && setupAction === setupCatalogShareValue && onboardingStep === "catalog");
  const activeView = pathname.startsWith("/calendario")
    ? "calendar"
    : pathname.startsWith("/servicios")
      ? "services"
        : pathname.startsWith("/personal")
          ? "personnel"
            : pathname.startsWith("/clientes")
              ? "customers"
              : pathname.startsWith("/pagos")
                ? "payments"
                : pathname.startsWith("/nueva-reserva")
                  ? "newBooking"
                  : pathname.startsWith("/estadisticas")
                    ? "statistics"
                    : pathname.startsWith("/metodos-de-pago")
                      ? "paymentMethods"
                      : pathname.startsWith("/referidos")
                        ? "referrals"
                        : pathname.startsWith("/sugerencias")
                          ? "suggestions"
                          : pathname.startsWith("/mensajes")
                            ? "messages"
                            : pathname.startsWith("/perfil")
                              ? "profile"
                              : "home";
  const navigationItems: NavigationItem[] = [
    { id: "home", label: messages.nav.home, icon: FiHome, href: "/inicio" },
    { id: "calendar", label: messages.nav.calendar, icon: FiCalendar, href: "/calendario" },
    { id: "personnel", label: messages.nav.personnel, icon: FiUsers, href: "/personal" },
    { id: "services", label: messages.nav.services, icon: FiGrid, href: "/servicios" },
    { id: "customers", label: messages.nav.customers, icon: FiUserCheck, href: "/clientes" },
    { id: "payments", label: messages.nav.payments, icon: FiDollarSign, href: "/pagos" },
    { id: "newBooking", label: messages.nav.newBooking, icon: FiPlusCircle, href: "/nueva-reserva" },
    { id: "statistics", label: messages.nav.statistics, icon: FiBarChart2, href: "/estadisticas" },
    { id: "paymentMethods", label: messages.nav.paymentMethods, icon: FiCreditCard, href: "/metodos-de-pago" },
    { id: "referrals", label: messages.nav.referrals, icon: FiGift, href: "/referidos" },
    { id: "suggestions", label: messages.nav.suggestions, icon: FiMessageSquare, href: "/sugerencias" },
    { id: "messages", label: messages.nav.messages, icon: FaWhatsapp, href: "/mensajes" },
    { id: "profile", label: messages.nav.profile, icon: FiUser, href: "/perfil" }
  ];
  const activeNavigationItem = navigationItems.find((item) => item.id === activeView) ?? navigationItems[0];

  useEffect(() => {
    if (
      didReconcileSubscription.current ||
      !businessId ||
      isLoading ||
      loadError ||
      profile.subscriptionTier !== "free"
    ) {
      return;
    }

    didReconcileSubscription.current = true;
    void refreshWorkspaceSubscription().then((result) => {
      if (result && result.status !== "verification_deferred" && result.subscriptionTier !== "free") {
        showToast({
          tone: "success",
          ...getSubscriptionActivationFeedback(messages, result.subscriptionTier)
        });
      }

      if (result?.status === "pending") {
        showToast({
          tone: "warning",
          title: messages.profile.subscriptionPendingTitle,
          description: messages.profile.subscriptionPendingDescription
        });
      }
    });
  }, [businessId, isLoading, loadError, messages, profile.subscriptionTier, refreshWorkspaceSubscription, showToast]);

  useEffect(() => {
    if (
      didShowFreeLimitToast.current ||
      isLoading ||
      !isFreePlan(profile.subscriptionTier) ||
      !hasReachedFreeMonthlyAppointmentLimit(monthlyUsage)
    ) {
      return;
    }

    didShowFreeLimitToast.current = true;
    showToast({
      tone: "warning",
      title: messages.toast.freeMonthlyLimitTitle,
      description: messages.toast.freeMonthlyLimitDescription.replace(
        "{limit}",
        String(freePlanLimits.monthlyAppointments)
      )
    });
  }, [monthlyUsage, isLoading, messages, profile.subscriptionTier, showToast]);

  if (loadError) {
    return (
      <main className={`theme-${theme} grid min-h-screen place-items-center bg-shell p-6 text-primary`}>
        <Card className="w-full max-w-md text-center">
          <BrandMark variant="full" size="md" align="center" className="mx-auto" priority />
          <h1 className="mt-2 text-xl font-bold text-primary">No pudimos cargar tu espacio</h1>
          <p className="mt-3 text-sm leading-6 text-muted">{loadError}</p>
          <div className="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              icon={<FiRefreshCw />}
              className="border-brand !text-brand-strong hover:bg-brand-soft hover:!text-brand-strong"
              onClick={() => window.location.reload()}
            >
              Refrescar
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="!text-brand-strong hover:bg-brand-soft hover:!text-brand-strong"
              onClick={() => void logout()}
            >
              Cerrar sesión
            </Button>
          </div>
        </Card>
      </main>
    );
  }

  if (isLoading && !businessId) {
    return <WorkspaceLoadingState theme={theme} />;
  }

  return (
    <div className={`theme-${theme} flex min-h-screen bg-shell text-primary`}>
      <div className="hidden xl:sticky xl:top-0 xl:block xl:h-screen">
        <NavigationSidebar
          items={navigationItems}
          activeView={activeView}
          isCollapsed={isSidebarCollapsed}
          messages={messages}
          onLogout={() => void logout()}
          onToggle={() => setIsSidebarCollapsed((current) => !current)}
          showProUpgrade={Boolean(businessId) && !isLoading && isFreePlan(profile.subscriptionTier)}
          account={profile}
        />
      </div>

      <div
        className={`fixed inset-0 z-50 transition xl:hidden ${
          isMobileSidebarOpen ? "pointer-events-auto" : "pointer-events-none"
        }`}
        aria-hidden={!isMobileSidebarOpen}
      >
        <button
          type="button"
          className={`absolute inset-0 cursor-pointer bg-primary/35 transition-opacity duration-300 ease-out ${
            isMobileSidebarOpen ? "opacity-100" : "opacity-0"
          }`}
          aria-label={messages.actions.closeMenu}
          onClick={() => setIsMobileSidebarOpen(false)}
        />
        <div
          className={`absolute left-0 top-0 h-dvh max-h-dvh transition-transform duration-300 ease-out ${
            isMobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <NavigationSidebar
            items={navigationItems}
            activeView={activeView}
            isCollapsed={false}
            messages={messages}
            mode="mobile"
            onNavigate={() => setIsMobileSidebarOpen(false)}
            onLogout={() => void logout()}
            onToggle={() => setIsMobileSidebarOpen(false)}
            showProUpgrade={Boolean(businessId) && !isLoading && isFreePlan(profile.subscriptionTier)}
            account={profile}
          />
        </div>
      </div>

      <main className="min-w-0 flex-1 overflow-x-hidden">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-subtle bg-sidebar px-4 xl:hidden">
          <Button
            size="icon"
            variant="ghost"
            aria-label={messages.actions.openMenu}
            onClick={() => setIsMobileSidebarOpen(true)}
          >
            <FiMenu />
          </Button>
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark variant="compact" size="sm" priority />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-muted">{messages.appName}</p>
              <h1 className="truncate text-base font-bold text-primary">{activeNavigationItem.label}</h1>
            </div>
          </div>
        </header>
        <div className="pb-safe-6 mx-auto grid min-w-0 max-w-[1440px] gap-6 overflow-auto px-4 pt-5 sm:px-6 lg:px-8 lg:pb-5">
          {!isLoading && pathname === "/inicio" && onboardingStep === "complete" &&
            !appointments.some((appointment) => appointment.source === "public") ? (
              <Card className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-bold text-primary">{messages.setupGuide.firstBooking}</h2>
                  <p className="text-sm text-muted">{messages.setupGuide.catalogHint}</p>
                </div>
                <Link href="/servicios?setup=share-catalog" className="flex items-center gap-2 font-semibold text-success">
                  <FaWhatsapp aria-hidden="true" /> {messages.services.whatsappShare}
                </Link>
              </Card>
            ) : null}
          {isLoading ? <ContentLoadingState /> : children}
        </div>
      </main>

      {pathname === "/inicio" && businessId && userId && !isLoading ? (
        <FreePlanUsagePrompt
          messages={messages}
          userId={userId}
          usage={monthlyUsage}
          tier={profile.subscriptionTier}
        />
      ) : null}
      <ToastViewport toasts={toasts} onDismiss={dismissToast} />
      {businessId && userId ? (
        <DashboardSetupGuide
          key={`${userId}:${businessId}`}
          copy={messages.setupGuide}
          step={isLoading ? null : onboardingStep}
          isInSetupFlow={isSetupFlow}
        />
      ) : null}
    </div>
  );
}

function ContentLoadingState() {
  return (
    <div className="grid min-h-[calc(100vh-8rem)] place-items-center">
      <span
        className="h-10 w-10 animate-spin rounded-full border-4 border-brand-strong border-t-transparent"
        aria-label="Cargando"
        role="status"
      />
    </div>
  );
}
