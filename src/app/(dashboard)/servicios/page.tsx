"use client";

import { useCallback } from "react";

import { ServicesView } from "@/features/scheduling/components/ServicesView";
import { useScheduling } from "@/features/scheduling/components/SchedulingProvider";
import { useSetupCreation } from "@/features/scheduling/components/useSetupCreation";

export default function ServicesSectionPage() {
  const { startsInCreateMode, startsInCatalogShareMode, leaveSetupCreation } = useSetupCreation();
  const { messages, appointments, archiveService, businessId, services, employees, recordCatalogOpening, paymentSettings, profile, saveService, deleteService, showToast, unarchiveService } = useScheduling();
  const handleCatalogOpen = useCallback(() => {
    void recordCatalogOpening().catch(() => {
      showToast({ tone: "error", title: messages.setupGuide.catalogCompletionError });
    });
  }, [messages.setupGuide.catalogCompletionError, recordCatalogOpening, showToast]);
  const isTransferConfigured = Boolean(
    paymentSettings.transfers.accountHolder.trim() &&
    paymentSettings.transfers.cbu.trim() &&
    paymentSettings.transfers.alias.trim() &&
    paymentSettings.transfers.receiptWhatsapp.trim()
  );

  return (
    <ServicesView
      key={String(startsInCreateMode)}
      startsInCreateMode={startsInCreateMode}
      startsInCatalogShareMode={startsInCatalogShareMode}
      onLeaveSetupCreation={leaveSetupCreation}
      onCatalogOpen={handleCatalogOpen}
      messages={messages}
      services={services}
      employees={employees}
      appointments={appointments}
      businessId={businessId}
      businessSlug={profile.businessSlug}
      subscriptionTier={profile.subscriptionTier}
      isMercadoPagoConfigured={paymentSettings.mercadoPago.isConfigured}
      isTransferConfigured={isTransferConfigured}
      onSaveService={saveService}
      onArchiveService={archiveService}
      onDeleteService={deleteService}
      onUnarchiveService={unarchiveService}
      onValidationWarning={() => showToast({ tone: "warning", title: messages.toast.formWarning })}
      onShareSuccess={() => showToast({ tone: "success", title: messages.toast.serviceLinkCopied })}
      onShareError={() => showToast({ tone: "error", title: messages.toast.serviceLinkCopyFailed })}
    />
  );
}
