import type { EmptyCatalogReason } from "@/features/scheduling/check-catalog";
import { Messages } from "@/features/scheduling/i18n/messages";
import { ShareResourceModal } from "@/features/scheduling/components/ServicesView/ShareResourceModal/ShareResourceModal";

type ShareCatalogModalProps = {
  isOpen?: boolean;
  messages: Messages;
  catalogUrl: string;
  validateCatalog: boolean | null;
  retryOnboardingStatus?: () => void;
  emptyCatalogReason: EmptyCatalogReason;
  onAssignStaff: () => void;
  onClose: () => void;
  onCopy: () => void;
};

export function ShareCatalogModal({
  isOpen = true,
  messages,
  catalogUrl,
  validateCatalog,
  retryOnboardingStatus,
  emptyCatalogReason,
  onAssignStaff,
  onClose,
  onCopy
}: ShareCatalogModalProps) {
  return (
    <ShareResourceModal
      isOpen={isOpen}
      messages={messages}
      title={messages.services.shareCatalogTitle}
      description={messages.services.shareCatalogDescription}
      qrAlt={messages.services.shareCatalogQrAlt}
      catalog
      validateCatalog={validateCatalog}
      retryOnboardingStatus={retryOnboardingStatus}
      emptyCatalogReason={emptyCatalogReason}
      onAssignStaff={onAssignStaff}
      url={catalogUrl}
      onClose={onClose}
      onCopy={onCopy}
    />
  );
}
