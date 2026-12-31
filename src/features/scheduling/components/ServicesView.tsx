import { ModalPresence } from "@/components/ui/Modal";
import { ChangeEvent, ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiArrowLeft, FiArrowRight, FiCheck, FiCopy, FiEdit2, FiGrid, FiInfo, FiMoreHorizontal, FiPlus, FiSearch, FiShare2, FiTrash2 } from "react-icons/fi";

import { PlanLimitIndicator } from "@/features/scheduling/components/PlanLimitIndicator";
import { PlanLimitModal } from "@/components/composed/PlanLimitModal";
import { EmptyListCard } from "@/components/composed/EmptyListCard";
import { SectionHeader } from "@/components/composed/SectionHeader";
import { StepProgress } from "@/components/composed/StepProgress";
import { DualActionSlot } from "@/components/composed/DualActionSlot";
import { useDualActionVisibility } from "@/components/composed/useDualActionVisibility";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CheckboxField } from "@/components/ui/CheckboxField";
import { FloatingInfoPopover } from "@/components/ui/FloatingInfoPopover";
import { SelectField } from "@/components/ui/SelectField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FormattingTextArea } from "@/components/ui/FormattingTextArea";
import { FormattedText } from "@/components/ui/FormattedText";
import { capServiceNumericInput, hasValidServiceNumericLimits } from "@/features/scheduling/service-numeric-limits";
import { isValidServiceDescription, serviceDescriptionMaxLength } from "@/features/scheduling/service-description";
import { TextField } from "@/components/ui/TextField";
import { cx } from "@/components/ui/utils";
import { useDropdownMotion } from "@/components/ui/useDropdownMotion";
import { AvailabilityEditor, dayKeys, getScheduleValidationMessage, maxRangesPerDay } from "@/features/scheduling/components/AvailabilityEditor";
import { employeeColorClasses } from "@/features/scheduling/components/employeeColors";
import { ShareCatalogModal, ShareServiceModal } from "@/features/scheduling/components/ServicesView/ShareResourceModal";
import { Messages } from "@/features/scheduling/i18n/messages";
import { hasVisibleResourceSlot, getVisibleResourceLimit, getPlanIncludedIds } from "@/features/scheduling/plan-limits";
import { hasValidServiceCustomFields, maxServiceCustomFields, normalizeServiceCustomFields } from "@/features/scheduling/service-custom-fields";
import {
  cancellationLeadMinutesToValue,
  cancellationLeadValueToMinutes,
  formatCancellationLeadTime,
  getCancellationLeadUnit,
  hasValidCancellationLeadMinutes,
  normalizeCancellationLeadMinutes,
  type CancellationLeadUnit
} from "@/features/scheduling/service-cancellation-policy";
import { Appointment, Employee, PaymentMethod, Service, ServiceAddon, ServiceCustomField, ServiceSchedule, SubscriptionTier, TimeRange } from "@/features/scheduling/types";
import { formatCurrency, formatServiceDuration } from "@/features/scheduling/utils/format";
import { createNewServiceDraft } from "@/lib/networking/endpoints/scheduling";

type ServicesViewProps = {
  messages: Messages;
  services: Service[];
  employees: Employee[];
  appointments: Appointment[];
  businessId: string | null;
  businessSlug: string;
  subscriptionTier: SubscriptionTier;
  startsInCreateMode?: boolean;
  startsInCatalogShareMode?: boolean;
  validateCatalog?: boolean | null;
  retryOnboardingStatus?: () => void;
  onLeaveSetupCreation?: () => void;
  isMercadoPagoConfigured: boolean;
  isTransferConfigured: boolean;
  onSaveService: (service: Service) => Promise<boolean>;
  onArchiveService: (serviceId: string) => Promise<boolean>;
  onDeleteService: (serviceId: string) => Promise<boolean>;
  onUnarchiveService: (serviceId: string) => Promise<boolean>;
  onValidationWarning: () => void;
  onShareSuccess: () => void;
  onShareError: () => void;
};

type ServicesMode = "grid" | "form";
type ServiceWizardStep = "details" | "booking" | "staff" | "schedule" | "review";
type ServiceStatusFilter = "all" | "visible" | "hidden" | "archived";
type ServiceMenuAction = "archive" | "delete" | "unarchive";

const paymentMethods: PaymentMethod[] = ["cash", "card", "transfer", "mixed"];
const allServiceSteps: ServiceWizardStep[] = ["details", "booking", "staff", "schedule", "review"];
const visibleServiceEmployeeLimit = 1;

export function ServicesView({
  messages,
  services,
  employees,
  appointments,
  businessId,
  businessSlug,
  subscriptionTier,
  startsInCreateMode = false,
  startsInCatalogShareMode = false,
  validateCatalog = false,
  retryOnboardingStatus,
  onLeaveSetupCreation,
  isMercadoPagoConfigured,
  isTransferConfigured,
  onSaveService,
  onArchiveService,
  onDeleteService,
  onUnarchiveService,
  onValidationWarning,
  onShareSuccess,
  onShareError
}: ServicesViewProps) {
  const rangeIdCounter = useRef(1);
  const hasVisibleSlot = hasVisibleResourceSlot(services, subscriptionTier, "services");
  const [mode, setMode] = useState<ServicesMode>(startsInCreateMode ? "form" : "grid");
  const [draft, setDraft] = useState<Service>(() => ({ ...createNewServiceDraft(), isVisible: hasVisibleSlot }));
  const [cancellationLeadUnit, setCancellationLeadUnit] = useState<CancellationLeadUnit>("days");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [isSavingService, setIsSavingService] = useState(false);
  const [savingVisibilityId, setSavingVisibilityId] = useState<string | null>(null);
  const [sharingService, setSharingService] = useState<Service | null>(null);
  const [isSharingCatalog, setIsSharingCatalog] = useState(false);
  const hasCompletedSetupResources = employees.some((employee) => !employee.isArchived) && services.some((service) => !service.isArchived);
  const isCatalogModalOpen = (isSharingCatalog || (startsInCatalogShareMode && hasCompletedSetupResources)) && Boolean(businessId) && mode === "grid";

  function closeCatalogModal() {
    setIsSharingCatalog(false);
    if (startsInCatalogShareMode) onLeaveSetupCreation?.();
  }
  const [lockedService, setLockedService] = useState<Service | null>(null);
  const [pendingMenuAction, setPendingMenuAction] = useState<{ serviceId: string; action: ServiceMenuAction } | null>(null);
  const [serviceSearchTerm, setServiceSearchTerm] = useState("");
  const [serviceStatusFilter, setServiceStatusFilter] = useState<ServiceStatusFilter>("all");
  const [serviceEmployeeFilter, setServiceEmployeeFilter] = useState("all");
  const includedVisibleIds = getPlanIncludedIds(services.filter((service) => !service.isArchived && service.isVisible), subscriptionTier, "services");
  const includedEmployeeIds = getPlanIncludedIds(employees.filter((employee) => !employee.isArchived && employee.isVisible), subscriptionTier, "employees");
  const assignableEmployees = employees.filter((employee) =>
    !employee.isArchived && employee.isVisible && (!includedEmployeeIds || includedEmployeeIds.has(employee.id))
  );
  const assignableEmployeeIds = new Set(assignableEmployees.map((employee) => employee.id));
  const visibleServices = services.filter((service) =>
    !service.isArchived && service.isVisible && (!includedVisibleIds || includedVisibleIds.has(service.id))
  );
  const emptyCatalogReason = !employees.some((employee) => !employee.isArchived) ? "noStaff"
    : !assignableEmployees.length ? "hiddenStaff"
    : !visibleServices.length ? "noPublicServices"
    : !visibleServices.some((service) => service.employeeIds.some((id) => assignableEmployeeIds.has(id))) ? "noAssignments"
    : "checkFailed";

  const serviceWizardStepOrder = allServiceSteps.filter((step) => step !== "schedule" || !draft.inheritEmployeeHours);
  const currentStep = serviceWizardStepOrder[currentStepIndex] ?? "details";
  const stepItems = serviceWizardStepOrder.map((step) => ({
    id: step,
    label: messages.services.steps[step]
  }));
  const filteredServices = services.filter((service) => {
    const normalizedSearch = serviceSearchTerm.trim().toLowerCase();
    const matchesSearch = !normalizedSearch || `${service.name} ${service.description}`.toLowerCase().includes(normalizedSearch);
    const matchesStatus =
      serviceStatusFilter === "all"
        ? !service.isArchived
        : serviceStatusFilter === "archived"
          ? service.isArchived
          : !service.isArchived && (serviceStatusFilter === "visible" ? service.isVisible : !service.isVisible);
    const matchesEmployee = serviceEmployeeFilter === "all" || service.employeeIds.includes(serviceEmployeeFilter);

    return matchesSearch && matchesStatus && matchesEmployee;
  }).sort((left, right) => Number(left.isArchived) - Number(right.isArchived) || left.name.localeCompare(right.name));
  const monthRange = getCurrentMonthRange();
  const wizardActionVisibility = useDualActionVisibility();

  function startCreate() {
    setDraft({ ...createNewServiceDraft(), isVisible: hasVisibleSlot });
    setCancellationLeadUnit("days");
    setEditingId(null);
    setCurrentStepIndex(0);
    setValidationMessage(null);
    setMode("form");
  }

  function startEdit(service: Service, step: ServiceWizardStep = "details") {
    setDraft(normalizeServiceDraft({
      ...service,
      employeeIds: [...service.employeeIds]
    }));
    setCancellationLeadUnit(getCancellationLeadUnit(service.cancellationLeadMinutes));
    setEditingId(service.id);
    setCurrentStepIndex(allServiceSteps.indexOf(step));
    setValidationMessage(null);
    setMode("form");
  }

  function startDuplicate(service: Service) {
    setDraft(normalizeServiceDraft({
      ...service,
      id: globalThis.crypto.randomUUID(),
      name: `${service.name} ${messages.services.copySuffix}`,
      isVisible: hasVisibleSlot && service.isVisible,
      addons: service.addons.map((addon, index) => ({
        ...addon,
        id: globalThis.crypto.randomUUID(),
        sortOrder: index
      })),
      customFields: service.customFields.map((field, index) => ({
        ...field,
        id: globalThis.crypto.randomUUID(),
        sortOrder: index
      })),
      schedule: structuredClone(service.schedule),
      employeeIds: [...service.employeeIds]
        .filter((employeeId) => assignableEmployeeIds.has(employeeId))
    }));
    setCancellationLeadUnit(getCancellationLeadUnit(service.cancellationLeadMinutes));
    setEditingId(null);
    setCurrentStepIndex(0);
    setValidationMessage(null);
    setMode("form");
  }

  function returnToGrid() {
    if (isSavingService) {
      return;
    }

    setMode("grid");
    setEditingId(null);
    setCurrentStepIndex(0);
    setValidationMessage(null);
    onLeaveSetupCreation?.();
  }

  function handleTextChange(field: keyof Service) {
    return (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      setDraft((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  function handleNumericTextChange(field: keyof Service) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      setDraft((current) => ({ ...current, [field]: capServiceNumericInput(field, parseNumericInput(event.target.value)) }));
    };
  }

  function handleCapacityBlur() {
    setDraft((current) => ({
      ...current,
      capacity: Math.max(current.capacity, 1)
    }));
  }

  function handleCancellationLeadChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.value && !/^\d+$/.test(event.target.value)) {
      return;
    }

    setDraft((current) => ({
      ...current,
      cancellationLeadMinutes: cancellationLeadValueToMinutes(Number(event.target.value || 0), cancellationLeadUnit)
    }));
  }

  function handleCancellationLeadUnitChange(nextUnit: CancellationLeadUnit) {
    setDraft((current) => ({
      ...current,
      cancellationLeadMinutes: cancellationLeadValueToMinutes(
        cancellationLeadMinutesToValue(current.cancellationLeadMinutes, nextUnit),
        nextUnit
      )
    }));
    setCancellationLeadUnit(nextUnit);
  }

  function handleVisibilityChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.checked && !hasVisibleResourceSlot(services, subscriptionTier, "services", draft.id)) {
      setLockedService(draft);
      return;
    }
    setDraft((current) => ({ ...current, isVisible: event.target.checked }));
  }

  function addAddon() {
    setDraft((current) => ({
      ...current,
      addons: [
        ...current.addons,
        {
          id: globalThis.crypto.randomUUID(),
          isActive: true,
          name: "",
          price: 0,
          sortOrder: current.addons.length
        }
      ]
    }));
  }

  function updateAddon(addonId: string, nextAddon: Partial<ServiceAddon>) {
    setDraft((current) => ({
      ...current,
      addons: current.addons.map((addon) => (
        addon.id === addonId ? { ...addon, ...nextAddon } : addon
      ))
    }));
  }

  function removeAddon(addonId: string) {
    setDraft((current) => ({
      ...current,
      addons: current.addons.filter((addon) => addon.id !== addonId)
    }));
  }

  function addCustomField() {
    setDraft((current) => {
      if (current.customFields.length >= maxServiceCustomFields) {
        return current;
      }

      return {
        ...current,
        customFields: [
          ...current.customFields,
          {
            id: globalThis.crypto.randomUUID(),
            isRequired: false,
            label: "",
            sortOrder: current.customFields.length
          }
        ]
      };
    });
  }

  function updateCustomField(fieldId: string, nextField: Partial<ServiceCustomField>) {
    setDraft((current) => ({
      ...current,
      customFields: current.customFields.map((field) => (
        field.id === fieldId ? { ...field, ...nextField } : field
      ))
    }));
  }

  function removeCustomField(fieldId: string) {
    setDraft((current) => ({
      ...current,
      customFields: current.customFields.filter((field) => field.id !== fieldId)
    }));
  }

  function toggleAssignedEmployee(employeeId: string) {
    setDraft((current) => ({
      ...current,
      employeeIds: current.employeeIds.includes(employeeId)
        ? current.employeeIds.filter((id) => id !== employeeId)
        : [...current.employeeIds, employeeId]
    }));
  }

  async function toggleServiceVisibility(service: Service) {
    if (!service.isVisible && !hasVisibleResourceSlot(services, subscriptionTier, "services", service.id)) {
      setLockedService(service);
      return;
    }
    if (savingVisibilityId) {
      return;
    }

    setSavingVisibilityId(service.id);

    await onSaveService({
      ...service,
      schedule: structuredClone(service.schedule),
      employeeIds: [...service.employeeIds],
      isVisible: !service.isVisible
    });

    setSavingVisibilityId(null);
  }

  async function copyServiceLink(service: Service) {
    if (!service.isVisible) {
      return;
    }

    try {
      await navigator.clipboard.writeText(getPublicServiceUrl(service, businessSlug || businessId));
      onShareSuccess();
    } catch {
      onShareError();
    }
  }

  async function copyCatalogLink() {
    if (!businessId) {
      onShareError();
      return;
    }

    try {
      await navigator.clipboard.writeText(getPublicCatalogUrl(businessSlug || businessId));
      onShareSuccess();
    } catch {
      onShareError();
    }
  }

  async function runServiceMenuAction(serviceId: string, action: ServiceMenuAction, callback: () => Promise<boolean>) {
    if (pendingMenuAction) {
      return;
    }

    setPendingMenuAction({ serviceId, action });

    try {
      await callback();
    } finally {
      setPendingMenuAction(null);
    }
  }

  function addRange(day: keyof ServiceSchedule) {
    const range: TimeRange = { id: `${day}-${rangeIdCounter.current}`, start: "09:00", end: "10:00" };
    rangeIdCounter.current += 1;
    setDraft((current) => ({
      ...current,
      schedule: {
        ...current.schedule,
        [day]: current.schedule[day].length >= maxRangesPerDay
          ? current.schedule[day]
          : [...current.schedule[day], range]
      }
    }));
  }

  function updateRange(day: keyof ServiceSchedule, rangeId: string, field: keyof TimeRange, value: string) {
    setDraft((current) => ({
      ...current,
      schedule: {
        ...current.schedule,
        [day]: current.schedule[day].map((range) => (
          range.id === rangeId ? { ...range, [field]: value } : range
        ))
      }
    }));
  }

  function removeRange(day: keyof ServiceSchedule, rangeId: string) {
    setDraft((current) => ({
      ...current,
      schedule: {
        ...current.schedule,
        [day]: current.schedule[day].filter((range) => range.id !== rangeId)
      }
    }));
  }

  function goToStep(index: number) {
    if (isSavingService) {
      return;
    }

    if (index !== currentStepIndex) {
      const stepValidationMessage = getServiceStepValidationMessage(currentStep, draft, messages, isMercadoPagoConfigured, isTransferConfigured);

      if (stepValidationMessage) {
        setValidationMessage(stepValidationMessage);
        onValidationWarning();
        return;
      }
    }

    setCurrentStepIndex(index);
    setValidationMessage(null);
  }

  function goToPreviousStep() {
    if (isSavingService) {
      return;
    }

    setCurrentStepIndex((current) => Math.max(current - 1, 0));
    setValidationMessage(null);
  }

  function goToNextStep() {
    if (isSavingService) {
      return;
    }

    const stepValidationMessage = getServiceStepValidationMessage(currentStep, draft, messages, isMercadoPagoConfigured, isTransferConfigured);

    if (stepValidationMessage) {
      setValidationMessage(stepValidationMessage);
      onValidationWarning();
      return;
    }

    setValidationMessage(null);
    setCurrentStepIndex((current) => Math.min(current + 1, serviceWizardStepOrder.length - 1));
  }

  async function submitForm() {
    if (isSavingService) {
      return;
    }

    const invalidStepIndex = serviceWizardStepOrder.findIndex((step) => getServiceStepValidationMessage(step, draft, messages, isMercadoPagoConfigured, isTransferConfigured));

    if (invalidStepIndex >= 0) {
      const invalidStep = serviceWizardStepOrder[invalidStepIndex] ?? "details";
      setCurrentStepIndex(invalidStepIndex);
      setValidationMessage(getServiceStepValidationMessage(invalidStep, draft, messages, isMercadoPagoConfigured, isTransferConfigured));
      onValidationWarning();
      return;
    }

    setIsSavingService(true);

    try {
      const existingEmployeeIds = new Set(services.find((service) => service.id === editingId)?.employeeIds ?? []);
      const didSave = await onSaveService(normalizeServiceDraft({
        ...draft,
        isVisible: draft.isVisible && hasVisibleResourceSlot(services, subscriptionTier, "services", draft.id),
        employeeIds: draft.employeeIds.filter((employeeId) => assignableEmployeeIds.has(employeeId) || existingEmployeeIds.has(employeeId))
      }));

      if (didSave) {
        setMode("grid");
        setEditingId(null);
        setValidationMessage(null);
        onLeaveSetupCreation?.();
      }
    } finally {
      setIsSavingService(false);
    }
  }

  const visibilityLimitModal = (
    <PlanLimitModal
        isOpen={Boolean(lockedService)}
        badge={messages.planLimits.lockedBadge}
        title={messages.planLimits.visibilityServiceTitle}
        description={messages.planLimits.visibilityServiceDescription.replace("{plan}", subscriptionTier.toUpperCase()).replace("{limit}", String(getVisibleResourceLimit(subscriptionTier, "services")))}
        actionLabel={messages.planLimits.infinityAction}
        onClose={() => setLockedService(null)}
      />
  );

  if (mode === "form") {
    return (
      <div className="grid gap-6">
        {visibilityLimitModal}
        <SectionHeader
          icon={<FiGrid />}
          eyebrow={messages.services.eyebrow}
          title={editingId ? messages.services.formTitleEdit : messages.services.formTitleCreate}
          description={messages.services.formDisclaimer}
          actions={
            <Button variant="secondary" disabled={isSavingService} onClick={returnToGrid}>{messages.actions.cancel}</Button>
          }
        />

        <StepProgress
          steps={stepItems}
          currentStepIndex={currentStepIndex}
          maxSelectableStepIndex={editingId ? stepItems.length - 1 : currentStepIndex}
          onStepSelect={goToStep}
        />

        <DualActionSlot ref={wizardActionVisibility.topRef} isVisible={wizardActionVisibility.showTopActions}>
          <WizardActions
            className="flex"
            currentStep={currentStep}
            currentStepIndex={currentStepIndex}
            isSaving={isSavingService}
            messages={messages}
            onCancel={returnToGrid}
            onPrevious={goToPreviousStep}
            onNext={goToNextStep}
            onSubmit={submitForm}
          />
        </DualActionSlot>

        {validationMessage ? (
          <div className="rounded-lg border border-danger bg-danger-soft p-4 text-sm font-semibold text-danger">
            {validationMessage}
          </div>
        ) : null}

        <div className="grid gap-5">
          {currentStep === "details" ? (
            <FormSection title={messages.services.detailsSection} description={messages.services.detailsSectionHint}>
            <div className="grid items-start gap-4">
              <TextField label={messages.services.name} value={draft.name} required onChange={handleTextChange("name")} />
            </div>
            <FormattingTextArea
              label={messages.services.descriptionLabel}
              value={draft.description}
              labels={messages.profile.descriptionFormatting}
              maxLength={serviceDescriptionMaxLength}
              helperText={`${draft.description.length}/${serviceDescriptionMaxLength}`}
              onChange={(description) => setDraft((current) => ({ ...current, description }))}
            />
            <CheckboxField
              label={messages.services.visible}
              checked={draft.isVisible}
              helperText={!editingId && !hasVisibleSlot ? messages.planLimits.newResourceHiddenHint : undefined}
              onChange={handleVisibilityChange}
            />
            </FormSection>
          ) : null}

          {currentStep === "booking" ? (
            <FormSection title={messages.services.bookingSection} description={messages.services.bookingSectionHint}>
            <div className="grid items-end gap-4 lg:grid-cols-3">
              <div>
                <TextField
                  label={messages.services.price}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  prefix="$"
                  maxLength={8}
                  value={formatNumericInputValue(draft.price, true)}
                  required
                  onChange={handleNumericTextChange("price")}
                />
              </div>
              <CheckboxField
                variant="plain"
                className="min-h-11 items-center lg:col-span-2"
                label={messages.services.hidePricePublicly}
                checked={draft.hidePricePublicly === true}
                onChange={(event) => setDraft((current) => ({ ...current, hidePricePublicly: event.target.checked }))}
              />
            </div>
            <div className="grid items-start gap-4 lg:grid-cols-3">
              <div>
                <TextField
                  label={messages.services.deposit}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  prefix="$"
                  maxLength={7}
                  helperText={draft.deposit > draft.price ? messages.services.depositExceedsPrice : undefined}
                  aria-invalid={draft.deposit > draft.price}
                  value={formatNumericInputValue(draft.deposit, true)}
                  onChange={handleNumericTextChange("deposit")}
                />
              </div>
              <div>
                <TextField
                  label={messages.services.leadTime}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  suffix={<span className="text-xs font-bold text-muted">{messages.services.minutesShort}</span>}
                  value={formatNumericInputValue(draft.reservationLeadMinutes)}
                  onChange={handleNumericTextChange("reservationLeadMinutes")}
                />
              </div>
              <div className="grid gap-2">
                  <div className="relative min-w-0">
                    <TextField
                      id="service-cancellation-lead"
                      label={messages.services.cancellationLeadTime}
                      inputMode="numeric"
                      min={0}
                      pattern="[0-9]*"
                      className="pr-32"
                      value={formatNumericInputValue(cancellationLeadMinutesToValue(draft.cancellationLeadMinutes, cancellationLeadUnit))}
                      onChange={handleCancellationLeadChange}
                    />
                    <div className="absolute bottom-1.5 right-1.5">
                      <SegmentedControl
                        label={messages.services.cancellationLeadTime}
                        value={cancellationLeadUnit}
                        options={[
                          { value: "days", label: messages.services.cancellationLeadUnitDays },
                          { value: "hours", label: messages.services.cancellationLeadUnitHours }
                        ]}
                        onChange={handleCancellationLeadUnitChange}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted">{messages.services.cancellationLeadZeroHint}</p>
              </div>
              <div className="grid gap-2">
                  <SelectField
                    label={messages.services.paymentMethod}
                    value={draft.paymentMethod}
                    required
                    onChange={handleTextChange("paymentMethod")}
                    options={paymentMethods.map((method) => ({
                      value: method,
                      label: messages.paymentMethods[method],
                      disabled: isPaymentMethodDisabled(method, isMercadoPagoConfigured, isTransferConfigured)
                    }))}
                  />
                {!isMercadoPagoConfigured || !isTransferConfigured ? (
                  <p className="text-xs text-warning">{messages.services.paymentMethodDisabledHint}</p>
                ) : null}
              </div>
              <div>
                <TextField
                  label={messages.services.durationMinutesLabel}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  suffix={<span className="text-xs font-bold text-muted">{messages.services.minutesShort}</span>}
                  maxLength={3}
                  helperText={messages.services.durationLimitHint}
                  value={formatNumericInputValue(draft.durationMinutes)}
                  required
                  onChange={handleNumericTextChange("durationMinutes")}
                />
              </div>
              <div>
                <TextField
                  label={messages.services.capacity}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  suffix={<span className="text-xs font-bold text-muted">{messages.services.peopleShort}</span>}
                  value={formatNumericInputValue(draft.capacity)}
                  required
                  onChange={handleNumericTextChange("capacity")}
                  onBlur={handleCapacityBlur}
                />
              </div>
            </div>
            <ServiceAddonsEditor
              addons={draft.addons}
              messages={messages}
              onAddAddon={addAddon}
              onRemoveAddon={removeAddon}
              onUpdateAddon={updateAddon}
            />
            <ServiceCustomFieldsEditor
              customFields={draft.customFields}
              messages={messages}
              onAddField={addCustomField}
              onRemoveField={removeCustomField}
              onUpdateField={updateCustomField}
            />
            </FormSection>
          ) : null}

          {currentStep === "staff" ? (
            <FormSection title={messages.services.staffSection} description={messages.services.staffSectionHint}>
            {assignableEmployees.length > 0 ? (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                {assignableEmployees.map((employee) => {
                  const isSelected = draft.employeeIds.includes(employee.id);

                  return (
                    <button
                      key={employee.id}
                      type="button"
                      onClick={() => toggleAssignedEmployee(employee.id)}
                      className={cx(
                        "flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                        isSelected ? "border-brand bg-brand-soft" : "border-subtle bg-input hover:bg-surface-strong"
                      )}
                    >
                      <span className={cx("h-3 w-3 shrink-0 rounded-full", employeeColorClasses[employee.color])} aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-primary">{employee.name}</span>
                        <span className="block truncate text-xs text-muted">{employee.role}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="rounded-lg border border-subtle bg-input p-4 text-sm font-semibold text-muted">
                {messages.services.emptyAssignedStaff}
              </p>
            )}
            <CheckboxField
              label={messages.services.inheritHours}
              checked={draft.inheritEmployeeHours === true}
              onChange={(event) => {
                const checked = event.target.checked;
                setDraft((current) => ({ ...current, inheritEmployeeHours: checked }));
              }}
            />
            {!draft.employeeIds.length && <p className="text-sm text-warning">{messages.services.unassigned}</p>}
            </FormSection>
          ) : null}

          {currentStep === "schedule" ? (
            <FormSection title={messages.services.scheduleSection} description={messages.services.scheduleSectionHint}>
            <AvailabilityEditor
              messages={messages}
              schedule={draft.schedule}
              onAddRange={addRange}
              onUpdateRange={updateRange}
              onRemoveRange={removeRange}
            />
            </FormSection>
          ) : null}

          {currentStep === "review" ? (
            <ServiceReview
              messages={messages}
              service={draft}
              employees={employees}
            />
          ) : null}
        </div>

        <DualActionSlot ref={wizardActionVisibility.bottomRef} isVisible={wizardActionVisibility.showBottomActions}>
          <WizardActions
            className="flex"
            currentStep={currentStep}
            currentStepIndex={currentStepIndex}
            isSaving={isSavingService}
            messages={messages}
            onCancel={returnToGrid}
            onPrevious={goToPreviousStep}
            onNext={goToNextStep}
            onSubmit={submitForm}
          />
        </DualActionSlot>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <SectionHeader
        icon={<FiGrid />}
        eyebrow={messages.services.eyebrow}
        title={messages.services.title}
        description={messages.services.description}
        actions={
          <div className="grid w-full grid-cols-1 gap-2 sm:w-auto sm:grid-cols-2">
            <Button className="w-full" variant="secondary" icon={<FiShare2 />} disabled={!businessId} onClick={() => setIsSharingCatalog(true)}>
              {messages.services.shareCatalogAction}
            </Button>
            <Button className="w-full" icon={<FiPlus />} onClick={startCreate}>
              {messages.actions.addService}
            </Button>
          </div>
        }
      />

      <Card className="flex items-start gap-3 bg-brand-soft">
        <FiInfo className="mt-1 shrink-0 text-brand-strong" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-bold text-primary">{messages.services.disclaimerTitle}</h2>
          <p className="mt-1 text-sm leading-6 text-muted">{messages.services.disclaimerDescription}</p>
        </div>
      </Card>

      <ServiceFilters
        messages={messages}
        employees={employees}
        searchTerm={serviceSearchTerm}
        statusFilter={serviceStatusFilter}
        employeeFilter={serviceEmployeeFilter}
        onSearchChange={setServiceSearchTerm}
        onStatusChange={setServiceStatusFilter}
        onEmployeeChange={setServiceEmployeeFilter}
      />

      <section className={filteredServices.length > 0 ? "overflow-hidden rounded-3xl border border-subtle bg-surface shadow-sm" : undefined}>
        {filteredServices.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[66rem] border-collapse text-left">
              <thead className="bg-shell text-xs font-bold uppercase tracking-[0.04em] text-muted">
                <tr>
                  <th className="px-4 py-3">{messages.services.serviceColumn}</th>
                  <th className="px-4 py-3">{messages.services.duration}</th>
                  <th className="px-4 py-3">{messages.services.price}</th>
                  <th className="px-4 py-3">{messages.services.paymentMethod}</th>
                  <th className="px-4 py-3">{messages.services.professionalsColumn}</th>
                  <th className="px-4 py-3">{messages.services.monthBookings}</th>
                  <th className="px-4 py-3">{messages.services.statusColumn}</th>
                  <th className="px-4 py-3 text-right">{messages.services.actionsColumn}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {filteredServices.map((service) => {
                  const isArchived = service.isArchived;
                  const isOutsidePlan = !isArchived && service.isVisible && includedVisibleIds !== null && !includedVisibleIds.has(service.id);
                  const serviceEmployees = employees.filter((employee) => !employee.isArchived && service.employeeIds.includes(employee.id));
                  const monthBookings = countServiceAppointmentsForMonth(service.id, appointments, monthRange);
                  const serviceActions = (
                          <ServiceActionsMenu
                            messages={messages}
                            service={service}
                            archiveOnly={isOutsidePlan}
                            disabled={pendingMenuAction !== null}
                            loadingAction={pendingMenuAction?.serviceId === service.id ? pendingMenuAction.action : null}
                            onShare={() => setSharingService(service)}
                            onEdit={() => startEdit(service)}
                            onDuplicate={() => startDuplicate(service)}
                            onArchive={() => runServiceMenuAction(service.id, "archive", () => onArchiveService(service.id))}
                            onDelete={() => runServiceMenuAction(service.id, "delete", () => onDeleteService(service.id))}
                            onUnarchive={() => runServiceMenuAction(service.id, "unarchive", () => onUnarchiveService(service.id))}
                          />
                  );
                  const visibilityControl = (
                          <VisibilitySwitch
                            messages={messages}
                            isVisible={service.isVisible}
                            isLoading={savingVisibilityId === service.id}
                            onToggle={() => void toggleServiceVisibility(service)}
                          />
                  );

                  return (
                    <tr key={service.id} className={cx("relative transition-colors hover:bg-brand-soft/45", isArchived && "bg-shell/70 opacity-60 grayscale", isOutsidePlan && "[&>td[data-plan-content]]:opacity-50 [&>td[data-plan-content]]:grayscale [&>td[data-plan-content]]:blur-[2px]")}>
                      <td className="px-4 py-4">
                        <div className={cx("flex min-w-0 items-center gap-3", isOutsidePlan && "opacity-50 grayscale blur-[2px]")} inert={isOutsidePlan} aria-hidden={isOutsidePlan}>
                          <div className="min-w-0">
                            <h2 className="truncate text-sm font-bold text-primary">{service.name}</h2>
                            {service.description ? (
                              <FormattedText className="mt-1 line-clamp-2 text-xs leading-5 text-muted" value={service.description} />
                            ) : null}
                          </div>
                        </div>
                        {isOutsidePlan ? (
                          <div data-plan-overlay className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-surface/40 p-3" role="group" aria-label={service.name}>
                            <div className="pointer-events-auto">
                              <PlanLimitIndicator label={messages.planLimits.lockedCardHint} onClick={() => setLockedService(service)} />
                            </div>
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-primary" data-plan-content inert={isOutsidePlan} aria-hidden={isOutsidePlan}>
                        {formatServiceDuration(service.durationMinutes, messages.services)}
                      </td>
                      <td className="px-4 py-4 text-sm" data-plan-content inert={isOutsidePlan} aria-hidden={isOutsidePlan}>
                        <p className="font-bold text-primary">{formatCurrency(service.price)}</p>
                        {service.deposit > 0 ? (
                          <p className="mt-1 text-xs font-semibold text-muted">{messages.services.depositShort} {formatCurrency(service.deposit)}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-primary" data-plan-content inert={isOutsidePlan} aria-hidden={isOutsidePlan}>
                        {getAcceptedPaymentLabels(service.paymentMethod, messages, isMercadoPagoConfigured, isTransferConfigured).join(", ")}
                      </td>
                      <td className="px-4 py-4" data-plan-content inert={isOutsidePlan} aria-hidden={isOutsidePlan}>
                        <ServiceEmployeePills messages={messages} employees={serviceEmployees} />
                      </td>
                      <td className="px-4 py-4 text-sm font-semibold text-primary" data-plan-content inert={isOutsidePlan} aria-hidden={isOutsidePlan}>
                        {monthBookings}
                      </td>
                      <td className={cx("px-4 py-4", isOutsidePlan && "relative z-20")}>
                        {isArchived ? (
                          <Badge tone="neutral">{messages.services.archived}</Badge>
                        ) : visibilityControl}
                      </td>
                      <td className={cx("relative px-4 py-4 text-right", isOutsidePlan && "z-20")}>
                        {serviceActions}

                      </td>

                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyListCard message={services.length > 0 ? messages.services.noResults : messages.services.empty} />
        )}
      </section>

      <ModalPresence>{sharingService ? (
        <ShareServiceModal
          key={sharingService.id}
          messages={messages}
          service={sharingService}
          serviceUrl={getPublicServiceUrl(sharingService, businessSlug || businessId)}
          onClose={() => setSharingService(null)}
          onCopy={() => void copyServiceLink(sharingService)}
        />
      ) : null}</ModalPresence>

      <ModalPresence>{isCatalogModalOpen && businessId ? (
        <ShareCatalogModal
          validateCatalog={validateCatalog}
          retryOnboardingStatus={retryOnboardingStatus}
          emptyCatalogReason={emptyCatalogReason}
          onAssignStaff={() => {
            closeCatalogModal();
            if (visibleServices.length) startEdit(visibleServices[0], "staff");
          }}
          messages={messages}
          catalogUrl={getPublicCatalogUrl(businessSlug || businessId)}
          onClose={closeCatalogModal}
          onCopy={() => void copyCatalogLink()}
        />
      ) : null}</ModalPresence>

      {visibilityLimitModal}
    </div>
  );
}

function getPublicServiceUrl(service: Service, businessKey: string | null) {
  if (businessKey) {
    return `${window.location.origin}/${businessKey}/${service.publicSlug || service.id}`;
  }

  return window.location.origin;
}

function getPublicCatalogUrl(businessKey: string) {
  return `${window.location.origin}/${businessKey}`;
}

function ServiceFilters({
  messages,
  employees,
  searchTerm,
  statusFilter,
  employeeFilter,
  onSearchChange,
  onStatusChange,
  onEmployeeChange
}: {
  messages: Messages;
  employees: Employee[];
  searchTerm: string;
  statusFilter: ServiceStatusFilter;
  employeeFilter: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: ServiceStatusFilter) => void;
  onEmployeeChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-[minmax(16rem,1fr)_auto_auto]">
      <label className="h-fit relative block">
        <FiSearch className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
        <span className="sr-only">{messages.services.searchPlaceholder}</span>
        <input
          type="search"
          value={searchTerm}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={messages.services.searchPlaceholder}
          className="h-11 w-full rounded-xl border border-subtle bg-input px-4 pl-10 text-sm text-primary shadow-sm outline-none transition placeholder:text-placeholder focus:border-brand focus:ring-2 focus:ring-focus"
        />
      </label>

      <SelectField
        value={statusFilter}
        onChange={(event) => onStatusChange(event.target.value as ServiceStatusFilter)}
        className="rounded-xl font-semibold shadow-sm md:w-44"
        options={[
          { value: "all", label: messages.services.allStatuses },
          { value: "visible", label: messages.services.visible },
          { value: "hidden", label: messages.services.hidden },
          { value: "archived", label: messages.services.archivedStatus }
        ]}
      />

      <SelectField
        value={employeeFilter}
        onChange={(event) => onEmployeeChange(event.target.value)}
        className="rounded-xl font-semibold shadow-sm md:w-56"
        options={[
          { value: "all", label: messages.services.allProfessionals },
          ...employees.filter((employee) => !employee.isArchived).map((employee) => ({
            value: employee.id,
            label: employee.name
          }))
        ]}
      />
    </div>
  );
}

function ServiceEmployeePills({ messages, employees }: { messages: Messages; employees: Employee[] }) {
  const visibleEmployees = employees.slice(0, visibleServiceEmployeeLimit);
  const hiddenEmployees = employees.slice(visibleServiceEmployeeLimit);
  const hiddenCount = Math.max(employees.length - visibleServiceEmployeeLimit, 0);

  if (employees.length === 0) {
    return <span className="text-sm text-muted">{messages.services.noProfessionals}</span>;
  }

  return (
    <div className="flex max-w-64 flex-nowrap items-center gap-2">
      {visibleEmployees.map((employee) => (
        <span key={employee.id} className="max-w-36 truncate rounded-full bg-shell px-3 py-1 text-xs font-semibold text-primary">
          {employee.name}
        </span>
      ))}
      {hiddenCount > 0 ? (
        <FloatingInfoPopover
          ariaLabel={`${hiddenCount} ${messages.services.professionalsColumn}`}
          className="shrink-0 rounded-full bg-shell px-3 py-1 text-xs font-semibold text-primary transition-colors hover:bg-brand-soft focus:outline-none focus:ring-2 focus:ring-focus"
          content={
            <span className="grid gap-1">
              {hiddenEmployees.map((employee) => (
                <span key={employee.id} className="block font-semibold text-primary">
                  {employee.name}
                </span>
              ))}
            </span>
          }
        >
          +{hiddenCount}
        </FloatingInfoPopover>
      ) : null}
    </div>
  );
}

function ServiceActionsMenu({
  messages,
  service,
  disabled,
  loadingAction,
  archiveOnly = false,
  onShare,
  onEdit,
  onDuplicate,
  onArchive,
  onUnarchive,
  onDelete
}: {
  messages: Messages;
  service: Service;
  disabled: boolean;
  archiveOnly?: boolean;
  loadingAction: ServiceMenuAction | null;
  onShare: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onArchive: () => Promise<void>;
  onUnarchive: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const hasLoadingAction = loadingAction !== null;

  const updateMenuPosition = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();

    if (!rect) {
      return;
    }

    const menuWidth = menuRef.current?.offsetWidth ?? 160;
    const menuHeight = menuRef.current?.offsetHeight ?? (archiveOnly ? 44 : service.isArchived ? 88 : 176);
    const gap = 8;
    const viewportPadding = 16;
    const nextLeft = Math.min(
      Math.max(viewportPadding, rect.right - menuWidth),
      window.innerWidth - menuWidth - viewportPadding
    );
    const opensUpward = rect.bottom + gap + menuHeight > window.innerHeight - viewportPadding;

    setMenuPosition({
      left: nextLeft,
      top: opensUpward
        ? Math.max(viewportPadding, rect.top - menuHeight - gap)
        : rect.bottom + gap
    });
  }, [archiveOnly, service.isArchived]);

  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;

      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }

      setIsOpen(false);
    }

    const frameId = window.requestAnimationFrame(updateMenuPosition);
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    document.addEventListener("mousedown", handlePointerDown);

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [isOpen, service.isArchived, updateMenuPosition]);

  function closeAndRun(action: () => void) {
    if (hasLoadingAction) {
      return;
    }

    setIsOpen(false);
    action();
  }

  async function runAsyncAction(action: () => Promise<void>) {
    if (hasLoadingAction) {
      return;
    }

    await action();
    setIsOpen(false);
  }

  const { isPresent } = useDropdownMotion({ isOpen, triggerRef: buttonRef, contentRef: menuRef, variant: "diagonal", ready: menuPosition !== null });

  return (
    <div className="relative inline-block">
      <button
        ref={buttonRef}
        type="button"
        className="grid h-8 w-8 cursor-pointer list-none place-items-center rounded-full text-muted transition hover:bg-shell hover:text-primary [&::-webkit-details-marker]:hidden"
        disabled={disabled && !hasLoadingAction}
        aria-label={messages.actions.openMenu}
        aria-expanded={isOpen}
        onClick={() => {
          if (!isOpen) setMenuPosition(null);
          setIsOpen((current) => !current);
        }}
      >
        <FiMoreHorizontal aria-hidden="true" />
      </button>
      {isPresent && typeof document !== "undefined" ? createPortal(
        <div
          ref={menuRef}
          inert={!isOpen}
          aria-hidden={!isOpen || undefined}
          className={cx("fixed z-50 grid min-w-40 overflow-hidden rounded-xl border border-subtle bg-surface p-1 text-sm shadow-lg", !menuPosition && "invisible")}
          style={{ left: menuPosition?.left ?? 0, top: menuPosition?.top ?? 0 }}
        >
        {!service.isArchived ? (
          <>
            {!archiveOnly ? (<>
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-primary hover:bg-shell disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!service.isVisible || hasLoadingAction}
              title={!service.isVisible ? messages.services.shareHiddenHint : messages.actions.share}
              onClick={() => closeAndRun(onShare)}
            >
              <FiShare2 aria-hidden="true" />
              {messages.actions.share}
            </button>
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-primary hover:bg-shell"
              disabled={hasLoadingAction}
              onClick={() => closeAndRun(onEdit)}
            >
              <FiEdit2 aria-hidden="true" />
              {messages.actions.edit}
            </button>
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-primary hover:bg-shell"
              disabled={hasLoadingAction}
              onClick={() => closeAndRun(onDuplicate)}
            >
              <FiCopy aria-hidden="true" />
              {messages.actions.duplicate}
            </button>
            </>) : null}
            <button
              type="button"
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-danger hover:bg-danger-soft disabled:cursor-wait disabled:opacity-70"
              disabled={hasLoadingAction}
              onClick={() => void runAsyncAction(onArchive)}
            >
              <MenuActionIcon isLoading={loadingAction === "archive"} icon={<FiTrash2 aria-hidden="true" />} />
              {messages.actions.archive}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-primary hover:bg-shell disabled:cursor-wait disabled:opacity-70"
            disabled={hasLoadingAction}
            onClick={() => void runAsyncAction(onUnarchive)}
          >
            <MenuActionIcon isLoading={loadingAction === "unarchive"} icon={<FiEdit2 aria-hidden="true" />} />
            {messages.actions.unarchive}
          </button>
        )}
        {service.isArchived ? (
          <button
            type="button"
            className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left font-semibold text-danger hover:bg-danger-soft disabled:cursor-wait disabled:opacity-70"
            disabled={hasLoadingAction}
            onClick={() => void runAsyncAction(onDelete)}
          >
            <MenuActionIcon isLoading={loadingAction === "delete"} icon={<FiTrash2 aria-hidden="true" />} />
            {messages.actions.delete}
          </button>
        ) : null}
      </div>
      , document.body) : null}
    </div>
  );
}

function MenuActionIcon({ isLoading, icon }: { isLoading: boolean; icon: ReactNode }) {
  return isLoading ? (
    <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
  ) : (
    <span className="grid place-items-center" aria-hidden="true">{icon}</span>
  );
}

function ServiceFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-input p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 font-semibold text-primary">{value}</dd>
    </div>
  );
}

function WizardActions({
  className,
  currentStep,
  currentStepIndex,
  isSaving,
  messages,
  onCancel,
  onPrevious,
  onNext,
  onSubmit
}: {
  className?: string;
  currentStep: ServiceWizardStep;
  currentStepIndex: number;
  isSaving: boolean;
  messages: Messages;
  onCancel: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className={cx("flex-row gap-3 sm:justify-between", className)}>
      {currentStepIndex > 0 ? (
        <div className="grid w-1/2 grid-cols-2 gap-3 sm:w-auto sm:flex">
          <Button className="w-full sm:w-auto" variant="secondary" disabled={isSaving} onClick={onCancel}>
            {messages.actions.cancel}
          </Button>
          <Button className="w-full sm:w-auto" variant="secondary" icon={<FiArrowLeft />} disabled={isSaving} onClick={onPrevious}>
            {messages.actions.back}
          </Button>
        </div>
      ) : (
        <Button className="w-1/2 sm:w-auto" variant="secondary" disabled={isSaving} onClick={onCancel}>
          {messages.actions.cancel}
        </Button>
      )}

      {currentStep === "review" ? (
        <Button className="w-1/2 sm:w-auto" icon={<FiCheck />} isLoading={isSaving} onClick={onSubmit}>
          {isSaving ? messages.actions.saving : messages.actions.save}
        </Button>
      ) : (
        <Button className="w-1/2 sm:w-auto" icon={<FiArrowRight />} disabled={isSaving} onClick={onNext}>
          {messages.actions.continue}
        </Button>
      )}
    </div>
  );
}

function VisibilitySwitch({
  messages,
  isVisible,
  isLoading,
  isDisabled = false,
  onToggle
}: {
  messages: Messages;
  isVisible: boolean;
  isLoading: boolean;
  isDisabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isVisible}
      disabled={isLoading || isDisabled}
      aria-busy={isLoading}
      onClick={onToggle}
      className={cx(
        "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2 text-[0.68rem] font-bold transition-all",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        "disabled:cursor-not-allowed disabled:opacity-55",
        isVisible ? "border-success bg-success-soft text-success" : "border-subtle bg-input text-muted",
        isLoading ? "animate-pulse" : ""
      )}
    >
      <span
        className={cx(
          "relative h-3.5 w-7 rounded-full transition-colors",
          isVisible ? "bg-success" : "bg-muted"
        )}
      >
        <span
          className={cx(
            "absolute top-0.5 h-2.5 w-2.5 rounded-full bg-surface transition-transform",
            isVisible ? "-translate-x-3" : "translate-x-0.5"
          )}
        />
      </span>
      <span className="min-w-10 text-left">
        {isLoading ? messages.services.savingVisibility : isVisible ? messages.services.visible : messages.services.hidden}
      </span>
    </button>
  );
}

function ServiceReview({ messages, service, employees }: { messages: Messages; service: Service; employees: Employee[] }) {
  const assignedEmployees = employees.filter((employee) => !employee.isArchived && employee.isVisible && service.employeeIds.includes(employee.id));
  const scheduleRangeCount = getScheduleRangeCount(service.schedule);
  const activeAddons = service.addons.filter((addon) => addon.name.trim() && addon.isActive);
  const activeCustomFields = service.customFields.filter((field) => field.label.trim());

  return (
    <FormSection title={messages.services.reviewSection} description={messages.services.reviewSectionHint}>
      <div className="grid gap-4">
        <div className="grid gap-4">
          <div>
            <Badge tone={service.isVisible ? "success" : "neutral"}>
              {service.isVisible ? messages.services.visible : messages.services.hidden}
            </Badge>
            <h2 className="mt-3 text-2xl font-bold text-primary">{service.name || messages.services.untitledService}</h2>
            <FormattedText className="mt-2 text-sm leading-6 text-muted" value={service.description || messages.services.emptyDescription} />
          </div>

          <dl className="grid grid-cols-2 gap-3 text-sm">
            <ServiceFact label={messages.services.price} value={formatCurrency(service.price)} />
            <ServiceFact label={messages.services.duration} value={`${service.durationMinutes} ${messages.services.minutes}`} />
            <ServiceFact label={messages.services.capacity} value={`${service.capacity} ${messages.services.people}`} />
            <ServiceFact label={messages.services.deposit} value={formatCurrency(service.deposit)} />
            <ServiceFact label={messages.services.paymentMethod} value={messages.paymentMethods[service.paymentMethod]} />
            <ServiceFact label={messages.services.cancellationLeadTime} value={formatCancellationLeadTime(service.cancellationLeadMinutes, messages)} />
            <ServiceFact label={messages.services.schedule} value={service.inheritEmployeeHours ? messages.services.inheritHours : `${scheduleRangeCount} ${messages.services.ranges}`} />
          </dl>
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-sm font-bold text-primary">{messages.services.addonsSection}</h3>
        {activeAddons.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {activeAddons.map((addon) => (
              <div key={addon.id} className="rounded-lg border border-subtle bg-input p-3">
                <p className="text-sm font-semibold text-primary">{addon.name}</p>
                <p className="mt-1 text-sm text-muted">+ {formatCurrency(addon.price)}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-subtle bg-input p-3 text-sm text-muted">{messages.services.emptyAddons}</p>
        )}
      </div>

      <div className="grid gap-3">
        <h3 className="text-sm font-bold text-primary">{messages.services.customFieldsSection}</h3>
        {activeCustomFields.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {activeCustomFields.map((field) => (
              <div key={field.id} className="rounded-lg border border-subtle bg-input p-3">
                <p className="text-sm font-semibold text-primary">{field.label}</p>
                <p className="mt-1 text-sm text-muted">
                  {field.isRequired ? messages.services.customFieldRequired : messages.services.customFieldOptional}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-subtle bg-input p-3 text-sm text-muted">{messages.services.emptyCustomFields}</p>
        )}
      </div>

      <div className="grid gap-3">
        <h3 className="text-sm font-bold text-primary">{messages.services.assignedStaff}</h3>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {assignedEmployees.map((employee) => (
            <div key={employee.id} className="flex items-center gap-3 rounded-lg border border-subtle bg-input p-3">
              <span className={cx("h-3 w-3 shrink-0 rounded-full", employeeColorClasses[employee.color])} aria-hidden="true" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-primary">{employee.name}</span>
                <span className="block truncate text-xs text-muted">{employee.role}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3">
        <h3 className="text-sm font-bold text-primary">{messages.services.schedule}</h3>
        {service.inheritEmployeeHours ? <p>{messages.services.inheritHours}</p> : scheduleRangeCount > 0 ? (
          <div className="grid gap-2">
            {dayKeys.map((day) => {
              const ranges = service.schedule[day] ?? [];

              if (ranges.length === 0) {
                return null;
              }

              return (
                <div key={day} className="rounded-lg border border-subtle bg-input p-3">
                  <p className="text-sm font-semibold text-primary">{messages.days[day]}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ranges.map((range) => (
                      <span key={range.id} className="rounded-lg border border-subtle bg-surface px-3 py-1 text-sm font-semibold text-primary">
                        {range.start} - {range.end}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-lg border border-subtle bg-input p-3 text-sm text-muted">{messages.services.emptySchedule}</p>
        )}
      </div>
    </FormSection>
  );
}

function ServiceAddonsEditor({
  addons,
  messages,
  onAddAddon,
  onRemoveAddon,
  onUpdateAddon
}: {
  addons: ServiceAddon[];
  messages: Messages;
  onAddAddon: () => void;
  onRemoveAddon: (addonId: string) => void;
  onUpdateAddon: (addonId: string, addon: Partial<ServiceAddon>) => void;
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-subtle bg-surface p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-primary">{messages.services.addonsSection}</h3>
          <p className="mt-1 text-sm leading-6 text-muted">{messages.services.addonsSectionHint}</p>
        </div>
        <Button size="sm" variant="secondary" icon={<FiPlus />} onClick={onAddAddon}>
          {messages.services.addAddon}
        </Button>
      </div>

      {addons.length > 0 ? (
        <div className="grid gap-3">
          {addons.map((addon) => (
            <div key={addon.id} className="grid gap-3 rounded-lg border border-subtle bg-input p-3 lg:grid-cols-[1fr_180px_120px_auto] lg:items-end">
              <TextField
                label={messages.services.addonName}
                value={addon.name}
                required
                onChange={(event) => onUpdateAddon(addon.id, { name: event.target.value })}
              />
              <TextField
                label={messages.services.addonPrice}
                inputMode="numeric"
                pattern="[0-9]*"
                value={formatNumericInputValue(addon.price, true)}
                required
                onChange={(event) => onUpdateAddon(addon.id, { price: parseNumericInput(event.target.value) })}
              />
              <CheckboxField
                label={messages.services.addonActive}
                checked={addon.isActive}
                onChange={(event) => onUpdateAddon(addon.id, { isActive: event.target.checked })}
              />
              <Button size="icon" variant="ghost" aria-label={messages.actions.delete} onClick={() => onRemoveAddon(addon.id)}>
                <FiTrash2 />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-subtle bg-input p-3 text-sm text-muted">{messages.services.emptyAddons}</p>
      )}
    </div>
  );
}

function ServiceCustomFieldsEditor({
  customFields,
  messages,
  onAddField,
  onRemoveField,
  onUpdateField
}: {
  customFields: ServiceCustomField[];
  messages: Messages;
  onAddField: () => void;
  onRemoveField: (fieldId: string) => void;
  onUpdateField: (fieldId: string, field: Partial<ServiceCustomField>) => void;
}) {
  const canAddField = customFields.length < maxServiceCustomFields;

  return (
    <div className="grid gap-3 rounded-xl border border-subtle bg-surface p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-base font-bold text-primary">{messages.services.customFieldsSection}</h3>
          <p className="mt-1 text-sm leading-6 text-muted">{messages.services.customFieldsSectionHint}</p>
        </div>
        <Button size="sm" variant="secondary" icon={<FiPlus />} disabled={!canAddField} onClick={onAddField}>
          {messages.services.addCustomField}
        </Button>
      </div>

      {customFields.length > 0 ? (
        <div className="grid gap-3">
          {customFields.map((field) => (
            <div key={field.id} className="grid gap-3 rounded-lg border border-subtle bg-input p-3 lg:grid-cols-[1fr_160px_auto] lg:items-end">
              <TextField
                label={messages.services.customFieldLabel}
                value={field.label}
                required
                onChange={(event) => onUpdateField(field.id, { label: event.target.value })}
              />
              <CheckboxField
                label={messages.services.customFieldRequired}
                checked={field.isRequired}
                onChange={(event) => onUpdateField(field.id, { isRequired: event.target.checked })}
              />
              <Button size="icon" variant="ghost" aria-label={messages.actions.delete} onClick={() => onRemoveField(field.id)}>
                <FiTrash2 />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-subtle bg-input p-3 text-sm text-muted">{messages.services.emptyCustomFields}</p>
      )}
    </div>
  );
}

function FormSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card className="grid gap-5">
      <div className="border-b border-subtle pb-4">
        <h2 className="text-lg font-bold text-primary">{title}</h2>
        <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
      </div>
      <div className="grid gap-4">{children}</div>
    </Card>
  );
}

function getServiceStepValidationMessage(
  step: ServiceWizardStep,
  service: Service,
  messages: Messages,
  isMercadoPagoConfigured: boolean,
  isTransferConfigured: boolean
) {
  if (step === "details" && !isValidServiceDescription(service.description)) {
    return messages.services.validation.descriptionLength;
  }

  if (step === "details" && !service.name.trim()) {
    return messages.services.validation.details;
  }

  if (step === "booking" && !hasValidBookingNumbers(service)) {
    return messages.services.validation.booking;
  }

  if (step === "booking" && isPaymentMethodDisabled(service.paymentMethod, isMercadoPagoConfigured, isTransferConfigured)) {
    return messages.services.validation.paymentMethod;
  }

  if (step === "booking" && !hasValidServiceCustomFields(service.customFields)) {
    return messages.services.validation.customFields;
  }

  if (step === "schedule" && getScheduleRangeCount(service.schedule) === 0) {
    return messages.services.validation.schedule;
  }

  if (step === "schedule") {
    return getScheduleValidationMessage(service.schedule, messages);
  }

  return null;
}

function isPaymentMethodDisabled(
  paymentMethod: PaymentMethod,
  isMercadoPagoConfigured: boolean,
  isTransferConfigured: boolean
) {
  if (paymentMethod === "card") {
    return !isMercadoPagoConfigured;
  }

  if (paymentMethod === "transfer") {
    return !isTransferConfigured;
  }

  if (paymentMethod === "mixed") {
    return !isMercadoPagoConfigured || !isTransferConfigured;
  }

  return false;
}

function getAcceptedPaymentLabels(
  paymentMethod: PaymentMethod,
  messages: Messages,
  isMercadoPagoConfigured: boolean,
  isTransferConfigured: boolean
) {
  if (paymentMethod === "mixed") {
    if (isMercadoPagoConfigured && isTransferConfigured) {
      return [messages.paymentMethods.mixed];
    }

    return [
      ...(isTransferConfigured ? [messages.paymentMethods.transfer] : []),
      ...(isMercadoPagoConfigured ? [messages.paymentMethods.card] : []),
      messages.paymentMethods.cash
    ];
  }

  return [messages.paymentMethods[paymentMethod]];
}

function hasValidBookingNumbers(service: Service) {
  const numericValues = [
    service.price,
    service.capacity,
    service.deposit,
    service.reservationLeadMinutes,
    service.cancellationLeadMinutes
  ];

  return (
    hasValidServiceNumericLimits(service) &&
    numericValues.every((value) => Number.isInteger(value) && value >= 0) &&
    Number.isInteger(service.durationMinutes) &&
    service.durationMinutes > 0 &&
    hasValidCancellationLeadMinutes(service.cancellationLeadMinutes) &&
    service.price > 0 &&
    service.capacity >= 1
  );
}

function normalizeServiceDraft(service: Service): Service {
  return {
    ...service,
    addons: service.addons.map((addon) => ({ ...addon })),
    customFields: normalizeServiceCustomFields(service.customFields),
    cancellationLeadMinutes: normalizeCancellationLeadMinutes(service.cancellationLeadMinutes),
    employeeIds: [...service.employeeIds],
    schedule: structuredClone(service.schedule)
  };
}

function getScheduleRangeCount(schedule: ServiceSchedule) {
  return Object.values(schedule).reduce((total, ranges) => total + ranges.length, 0);
}

function getCurrentMonthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  return {
    start: formatDateKey(start),
    end: formatDateKey(end)
  };
}

function countServiceAppointmentsForMonth(
  serviceId: string,
  appointments: Appointment[],
  monthRange: { start: string; end: string }
) {
  return appointments.filter((appointment) => (
    appointment.serviceId === serviceId &&
    appointment.appointmentStatus !== "cancelled" &&
    appointment.appointmentStatus !== "rescheduled" &&
    appointment.date >= monthRange.start &&
    appointment.date <= monthRange.end
  )).length;
}

function formatDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatNumericInputValue(value: number, hideZero = false) {
  return hideZero && value === 0 ? "" : String(value);
}

function parseNumericInput(value: string) {
  const digits = value.replace(/\D/g, "");

  return digits ? Number(digits) : 0;
}
