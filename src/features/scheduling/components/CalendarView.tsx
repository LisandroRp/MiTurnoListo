import { ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  FiCalendar,
  FiEye,
  FiCheck,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
  FiMail,
  FiDollarSign,
  FiMessageSquare,
  FiPhone,
  FiSearch,
  FiTrash2,
  FiUser,
  FiUserX,
  FiX
} from "react-icons/fi";

import { CalendarExceptionsMenu } from "@/features/scheduling/components/CalendarView/CalendarExceptionsMenu";
import { employeeToneClasses as appointmentToneClasses } from "@/features/scheduling/components/employeeColors";
import { SpecialAvailabilityModal } from "@/features/scheduling/components/CalendarView/SpecialAvailabilityModal";
import { AppointmentPaymentModal } from "@/features/scheduling/components/AppointmentPaymentModal";
import { CollapsibleRow } from "@/components/composed/CollapsibleRow";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getModalFadeDuration, Modal, ModalPresence } from "@/components/ui/Modal";
import { SelectField } from "@/components/ui/SelectField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { TextField } from "@/components/ui/TextField";
import { cx } from "@/components/ui/utils";
import { useDropdownMotion } from "@/components/ui/useDropdownMotion";
import { SectionHeader } from "@/components/composed/SectionHeader";
import { getAvailableSlotsForEmployees, isDateBlocked } from "@/features/booking-flow/utils/booking";
import { BusinessDayBlocksModal } from "@/features/scheduling/components/CalendarView/BusinessDayBlocksModal";
import { getDayKeyForDate } from "@/features/scheduling/components/dashboardTeamUtils";
import { Messages } from "@/features/scheduling/i18n/messages";
import { freePlanLimits, getMonthlyAppointmentUsage, hasReachedFreeMonthlyAppointmentLimit, isFreePlan } from "@/features/scheduling/plan-limits";
import { getCancellationDeadline } from "@/features/scheduling/service-cancellation-policy";
import { Appointment, BusinessDayBlock, CalendarMode, Employee, Service, SpecialAvailability } from "@/features/scheduling/types";
import { getDateLabel } from "@/features/scheduling/utils/format";


const employeeDotClasses: Record<string, string> = {
  "employee-coral": "bg-employee-coral",
  "employee-amber": "bg-employee-amber",
  "employee-blue": "bg-employee-blue",
  "employee-indigo": "bg-employee-indigo",
  "employee-green": "bg-employee-green",
  "employee-teal": "bg-employee-teal",
  "employee-violet": "bg-employee-violet",
  "employee-rose": "bg-employee-rose",
  "employee-cyan": "bg-employee-cyan",
  "employee-olive": "bg-employee-olive",
  "employee-magenta": "bg-employee-magenta",
  "employee-orange": "bg-employee-orange",
  "employee-slate": "bg-employee-orange"
};

type CalendarViewProps = {
  messages: Messages;
  employees: Employee[];
  services: Service[];
  appointments: Appointment[];
  businessDayBlocks: BusinessDayBlock[];
  timeZone?: string;
  subscriptionTier: string;
  mode: CalendarMode;
  focusedDate: string;
  selectedEmployeeIds: string[];
  employeeQuery: string;
  onModeChange: (mode: CalendarMode) => void;
  onFocusedDateChange: (date: string) => void;
  onEmployeeQueryChange: (value: string) => void;
  onToggleEmployee: (employeeId: string) => void;
  onDeleteAppointment: (appointmentId: string, cancellationReason: string) => Promise<boolean> | void;
  onDeleteBusinessDayBlock: (dayBlockId: string) => Promise<boolean> | void;
  onMarkAppointmentNoShow: (appointmentId: string) => Promise<boolean> | void;
  onMarkAppointmentPaid: (appointmentId: string, amount?: number, paymentNote?: string) => Promise<boolean> | void;
  onRescheduleAppointment: (appointmentId: string, date: string, employeeId: string, startTime: string, endTime: string) => Promise<boolean> | void;
  onSaveSpecialAvailability: (opening: SpecialAvailability) => Promise<boolean> | void;
  onDeleteSpecialAvailability: (id: string) => Promise<boolean> | void;
  onSaveBusinessDayBlock: (dayBlock: BusinessDayBlock) => Promise<boolean> | void;
};

const modes: CalendarMode[] = ["day", "week", "month"];
const monthWeekdayLabels = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const dayAppointmentCardHeightPx = 148;
const dayEmptyHourHeightPx = 64;

export function CalendarView({
  messages,
  employees,
  services,
  appointments,
  businessDayBlocks,
  subscriptionTier,
  timeZone,
  mode,
  focusedDate,
  selectedEmployeeIds,
  employeeQuery,
  onModeChange,
  onFocusedDateChange,
  onEmployeeQueryChange,
  onToggleEmployee,
  onDeleteAppointment,
  onDeleteBusinessDayBlock,
  onMarkAppointmentNoShow,
  onMarkAppointmentPaid,
  onRescheduleAppointment,
  onSaveBusinessDayBlock,
  onSaveSpecialAvailability,
  onDeleteSpecialAvailability
}: CalendarViewProps) {
  const calendarControlsRef = useRef<HTMLDivElement>(null);
  const [isSpecialAvailabilityOpen, setIsSpecialAvailabilityOpen] = useState(false);
  const [dayBlocksTarget, setDayBlocksTarget] = useState<"business" | "employee" | null>(null);
  const selectableEmployees = employees.filter((employee) => !employee.isArchived);
  const selectableEmployeeIds = new Set(selectableEmployees.map((employee) => employee.id));
  const visibleEmployees = selectableEmployees.filter((employee) => selectedEmployeeIds.includes(employee.id));
  const safeFocusedDate = getSafeFocusedDate(focusedDate);
  const activeAppointments = appointments.filter((appointment) => appointment.appointmentStatus !== "cancelled");
  const visibleAppointments = appointments.filter((appointment) => (
    selectableEmployeeIds.has(appointment.employeeId) &&
    selectedEmployeeIds.includes(appointment.employeeId)
  ));
  const monthlyAppointmentUsage = getMonthlyAppointmentUsage(appointments, new Date(), timeZone);
  const shouldShowFreeLimit = isFreePlan(subscriptionTier);
  const hasReachedFreeLimit = hasReachedFreeMonthlyAppointmentLimit(monthlyAppointmentUsage);
  const weekDates = getWeekDates(safeFocusedDate);
  const monthGridDates = getMonthGridDates(safeFocusedDate);
  const periodDates = mode === "day"
    ? [safeFocusedDate]
    : mode === "week"
      ? weekDates
      : monthGridDates.filter((date): date is string => Boolean(date));
  const periodDateSet = new Set(periodDates);
  const periodVisibleAppointments = visibleAppointments.filter((appointment) => periodDateSet.has(appointment.date));
  const periodActiveAppointments = activeAppointments.filter((appointment) => periodDateSet.has(appointment.date));
  const contextualEmployees = selectableEmployees.filter((employee) =>
    hasEmployeeAppointmentInDates(employee.id, periodActiveAppointments)
  );
  const filteredEmployeeOptions = selectableEmployees.filter((employee) =>
    employee.name.toLowerCase().includes(employeeQuery.toLowerCase())
  );
  const periodLabel = getPeriodLabel(safeFocusedDate, mode);

  function movePeriod(direction: "previous" | "next") {
    const currentDate = new Date(`${safeFocusedDate}T12:00:00`);
    const nextDate = new Date(currentDate);
    const multiplier = direction === "next" ? 1 : -1;

    if (mode === "day") {
      nextDate.setDate(currentDate.getDate() + multiplier);
    }

    if (mode === "week") {
      nextDate.setDate(currentDate.getDate() + multiplier * 7);
    }

    if (mode === "month") {
      nextDate.setMonth(currentDate.getMonth() + multiplier, 1);
    }

    onFocusedDateChange(nextDate.toISOString().slice(0, 10));
  }

  return (
    <div className="grid min-w-0 gap-6">
      <SectionHeader
        icon={<FiCalendar />}
        eyebrow={messages.calendar.eyebrow}
        title={messages.calendar.title}
        description={messages.calendar.description}
        actions={
          <div className="flex flex-wrap items-end justify-end gap-3">
            <CalendarExceptionsMenu
              messages={messages}
              onBusinessBlockedDays={() => setDayBlocksTarget("business")}
              onEmployeeBlockedDays={() => setDayBlocksTarget("employee")}
              onSpecialHours={() => setIsSpecialAvailabilityOpen(true)}
            />
            <div className="flex shrink-0 rounded-lg border border-subtle bg-surface p-1">
              {modes.map((item) => (
                <Button
                  key={item}
                  size="sm"
                  variant={mode === item ? "primary" : "ghost"}
                  onClick={() => onModeChange(item)}
                >
                  {messages.calendar[item]}
                </Button>
              ))}
            </div>
          </div>
        }
      />

      <ModalPresence>{isSpecialAvailabilityOpen ? (
        <SpecialAvailabilityModal
          services={services} employees={employees} dayBlocks={businessDayBlocks} messages={messages}
          initialDate={safeFocusedDate} isOpen onClose={() => setIsSpecialAvailabilityOpen(false)}
          onSave={onSaveSpecialAvailability} onDelete={onDeleteSpecialAvailability}
        />
      ) : null}</ModalPresence>

      <ModalPresence>{dayBlocksTarget ? <BusinessDayBlocksModal
        key={dayBlocksTarget}
        target={dayBlocksTarget}
        dayBlocks={businessDayBlocks}
        employees={employees}
        isOpen
        messages={messages}
        onClose={() => setDayBlocksTarget(null)}
        onDelete={onDeleteBusinessDayBlock}
        onSave={onSaveBusinessDayBlock}
      /> : null}</ModalPresence>

      {shouldShowFreeLimit ? (
        <Card className={cx("border-brand bg-brand-soft", hasReachedFreeLimit ? "ring-2 ring-brand/20" : "")}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-bold text-brand-strong">
                {hasReachedFreeLimit ? messages.calendar.freeLimitReachedTitle : messages.calendar.freeLimitTitle}
              </h2>
              <p className="mt-1 text-sm leading-6 text-primary">
                {formatLimitMessage(
                  hasReachedFreeLimit
                    ? messages.calendar.freeLimitReachedDescription
                    : messages.calendar.freeLimitDescription,
                  monthlyAppointmentUsage,
                  freePlanLimits.monthlyAppointments
                )}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-surface px-3 py-1 text-sm font-bold text-brand-strong">
              {monthlyAppointmentUsage}/{freePlanLimits.monthlyAppointments}
            </span>
          </div>
        </Card>
      ) : null}

      <section className="min-w-0">
        <Card className="min-h-[680px] min-w-0 overflow-visible p-0">
          <div className="flex flex-col gap-4 border-b border-subtle p-5 lg:flex-row lg:items-start lg:justify-between">
            <CollapsibleRow heightReference={calendarControlsRef} title={messages.calendar.visibleEmployees} expandLabel={messages.calendar.expandEmployees} collapseLabel={messages.calendar.collapseEmployees}>
                {contextualEmployees.map((employee) => {
                  const isSelected = selectedEmployeeIds.includes(employee.id);

                  return (
                    <button
                      key={employee.id}
                      type="button"
                      onClick={() => onToggleEmployee(employee.id)}
                      className={cx(
                        "grid max-w-64 cursor-pointer gap-0.5 rounded-lg border px-3 py-2 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-sm",
                        appointmentToneClasses[employee.color] ?? appointmentToneClasses["employee-blue"],
                        isSelected ? "opacity-100 ring-2 ring-brand/20" : "opacity-45 grayscale hover:opacity-70"
                      )}
                      aria-pressed={isSelected}
                    >
                      <span className="block truncate text-xs font-bold leading-4 text-primary">
                        <span aria-hidden="true" className={cx("mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle", employeeDotClasses[employee.color] ?? employeeDotClasses["employee-blue"])} />
                        {employee.name}
                      </span>
                      <span className="block truncate text-[11px] font-semibold leading-4 text-muted">{employee.role}</span>
                    </button>
                  );
                })}
            </CollapsibleRow>
            <div ref={calendarControlsRef} className="grid w-full shrink-0 gap-2 sm:w-80">
              <div className="flex w-full items-center justify-around gap-2 rounded-lg border border-subtle bg-input p-1">
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={messages.calendar.previousPeriod}
                  title={messages.calendar.previousPeriod}
                  onClick={() => movePeriod("previous")}
                >
                  <FiChevronLeft />
                </Button>
                <p className="min-w-44 px-2 text-center text-sm font-semibold text-primary">{periodLabel}</p>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={messages.calendar.nextPeriod}
                  title={messages.calendar.nextPeriod}
                  onClick={() => movePeriod("next")}
                >
                  <FiChevronRight />
                </Button>
              </div>
              <EmployeeDropdown
                messages={messages}
                employees={filteredEmployeeOptions}
                selectedEmployeeIds={selectedEmployeeIds}
                employeeQuery={employeeQuery}
                onEmployeeQueryChange={onEmployeeQueryChange}
                onToggleEmployee={onToggleEmployee}
              />
              <span className="px-1 text-sm font-semibold text-muted">
                {periodVisibleAppointments.length} {messages.calendar.appointments}
              </span>
            </div>
          </div>

          {mode === "day" ? (
            <DayCalendar
              messages={messages}
              focusedDate={safeFocusedDate}
              businessDayBlocks={businessDayBlocks}
              employees={visibleEmployees}
              allEmployees={employees}
              services={services}
              allAppointments={activeAppointments}
              appointments={periodVisibleAppointments.filter((appointment) => appointment.date === safeFocusedDate)}
              onDeleteAppointment={onDeleteAppointment}
              onMarkAppointmentNoShow={onMarkAppointmentNoShow}
              onMarkAppointmentPaid={onMarkAppointmentPaid}
              onRescheduleAppointment={onRescheduleAppointment}
            />
          ) : null}

          {mode === "week" ? (
            <DateGroupedCalendar
              messages={messages}
              dates={weekDates}
              focusedDate={safeFocusedDate}
              businessDayBlocks={businessDayBlocks}
              services={services}
              employees={employees}
              allAppointments={activeAppointments}
              appointments={periodVisibleAppointments}
              onDateClick={(date) => {
                onFocusedDateChange(date);
                onModeChange("day");
              }}
              onDeleteAppointment={onDeleteAppointment}
              onMarkAppointmentNoShow={onMarkAppointmentNoShow}
              onMarkAppointmentPaid={onMarkAppointmentPaid}
              onRescheduleAppointment={onRescheduleAppointment}
            />
          ) : null}

          {mode === "month" ? (
            <MonthCalendar
              messages={messages}
              dates={monthGridDates}
              employees={employees}
              appointments={periodVisibleAppointments}
              businessDayBlocks={businessDayBlocks}
              focusedDate={safeFocusedDate}
              onDateClick={(date) => {
                onFocusedDateChange(date);
                onModeChange("week");
              }}
            />
          ) : null}
        </Card>
      </section>
    </div>
  );
}

type EmployeeDropdownProps = {
  messages: Messages;
  employees: Employee[];
  selectedEmployeeIds: string[];
  employeeQuery: string;
  onEmployeeQueryChange: (value: string) => void;
  onToggleEmployee: (employeeId: string) => void;
};

function EmployeeDropdown({
  messages,
  employees,
  selectedEmployeeIds,
  employeeQuery,
  onEmployeeQueryChange,
  onToggleEmployee
}: EmployeeDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const contentId = useId();
  const { isPresent } = useDropdownMotion({ isOpen, triggerRef: trigger, contentRef: content, variant: "vertical" });

  return (
    <div className="relative">
      <Button
        ref={trigger}
        aria-expanded={isOpen}
        aria-controls={contentId}
        variant="secondary"
        className="h-[50px] w-full min-w-48 justify-between px-5"
        onClick={() => setIsOpen((current) => !current)}
      >
        <span>{messages.calendar.employees}</span>
        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand-strong">
          {selectedEmployeeIds.length}
        </span>
        <FiChevronDown className={cx("transition-transform", isOpen ? "rotate-180" : "")} aria-hidden="true" />
      </Button>

      {isPresent ? (
        <div ref={content} id={contentId} inert={!isOpen} aria-hidden={!isOpen || undefined} className="absolute z-20 mt-2 grid w-fit min-w-80 max-w-[min(26rem,calc(100vw-2rem))] gap-3 rounded-lg border border-subtle bg-surface p-3 shadow-lg lg:left-auto lg:right-0">
          <TextField
            label={messages.calendar.searchEmployee}
            value={employeeQuery}
            onChange={(event) => onEmployeeQueryChange(event.target.value)}
            prefix={<FiSearch />}
          />

          <div className="grid max-h-72 gap-2 overflow-y-auto py-2">
            {employees.map((employee) => {
              const isSelected = selectedEmployeeIds.includes(employee.id);

              return (
                <button
                  key={employee.id}
                  type="button"
                  onClick={() => onToggleEmployee(employee.id)}
                  className={cx(
                    "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:shadow-sm",
                    appointmentToneClasses[employee.color] ?? appointmentToneClasses["employee-blue"],
                    isSelected ? "ring-2 ring-brand/25" : "border-subtle bg-shell opacity-60 grayscale hover:bg-shell"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold leading-5 text-primary">{employee.name}</span>
                    <span className="block truncate text-xs text-muted">{employee.role}</span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-muted">
                    <span>{employee.isVisible ? messages.services.visible : messages.services.hidden}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function formatLimitMessage(message: string, count: number, limit: number) {
  return message.replace("{count}", String(count)).replace("{limit}", String(limit));
}

type CalendarContentProps = {
  messages: Messages;
  focusedDate?: string;
  businessDayBlocks: BusinessDayBlock[];
  employees: Employee[];
  allEmployees: Employee[];
  services: Service[];
  allAppointments: Appointment[];
  appointments: Appointment[];
  onDeleteAppointment: (appointmentId: string, cancellationReason: string) => Promise<boolean> | void;
  onMarkAppointmentNoShow: (appointmentId: string) => Promise<boolean> | void;
  onMarkAppointmentPaid: (appointmentId: string, amount?: number, paymentNote?: string) => Promise<boolean> | void;
  onRescheduleAppointment: (appointmentId: string, date: string, employeeId: string, startTime: string, endTime: string) => Promise<boolean> | void;
};

function DayCalendar({
  messages,
  focusedDate,
  businessDayBlocks,
  allEmployees,
  services,
  allAppointments,
  appointments,
  onDeleteAppointment,
  onMarkAppointmentNoShow,
  onMarkAppointmentPaid,
  onRescheduleAppointment
}: CalendarContentProps) {
  const dayBlock = focusedDate ? getDateBlock(focusedDate, businessDayBlocks) : null;
  const hourLabels = getDayCalendarHourLabels(appointments);

  return (
    <div className="max-w-full min-w-0">
      <div className="border-b border-subtle bg-input px-4 py-3 text-sm font-semibold capitalize text-primary">
        {focusedDate ? getDateLabel(focusedDate) : ""}
      </div>
      {dayBlock ? (
        <div className="border-b border-subtle bg-warning-soft px-4 py-3 text-sm font-semibold text-warning">
          {messages.calendar.closedDay}: {dayBlock.reason}
        </div>
      ) : null}
      {appointments.length === 0 && !dayBlock ? (
        <EmptyCalendar messages={messages} />
      ) : (
        <div className="divide-y divide-subtle">
          {hourLabels.map((time) => {
            const hourAppointments = appointments
              .filter((appointment) => appointment.startTime.startsWith(time.slice(0, 2)))
              .sort((left, right) => left.startTime.localeCompare(right.startTime) || left.endTime.localeCompare(right.endTime));

            return (
              <div key={time} className="grid grid-cols-[5rem_minmax(0,1fr)]">
                <div className="border-r border-subtle bg-surface p-3 text-sm font-semibold text-muted">{time}</div>
                <div className={cx("grid gap-3 p-3", hourAppointments.length === 0 ? "min-h-16" : "")}>
                  {hourAppointments.map((appointment) => {
                    const employee = allEmployees.find((item) => item.id === appointment.employeeId);
                    const service = services.find((item) => item.id === appointment.serviceId);

                    return (
                      <div key={appointment.id} className="[&>button]:h-full [&>button]:overflow-hidden" style={{ height: dayAppointmentCardHeightPx }}>
                        <AppointmentCard
                          messages={messages}
                          appointment={appointment}
                          employee={employee}
                          service={service}
                          serviceName={service?.name}
                          employeeName={employee?.name}
                          employees={allEmployees}
                          appointments={allAppointments}
                          businessDayBlocks={businessDayBlocks}
                          onDeleteAppointment={onDeleteAppointment}
                          onMarkAppointmentNoShow={onMarkAppointmentNoShow}
                          onMarkAppointmentPaid={onMarkAppointmentPaid}
                          onRescheduleAppointment={onRescheduleAppointment}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

type DateGroupedCalendarProps = {
  messages: Messages;
  dates: string[];
  focusedDate: string;
  businessDayBlocks: BusinessDayBlock[];
  services: Service[];
  employees: Employee[];
  allAppointments: Appointment[];
  appointments: Appointment[];
  onDateClick: (date: string) => void;
  onDeleteAppointment: (appointmentId: string, cancellationReason: string) => Promise<boolean> | void;
  onMarkAppointmentNoShow: (appointmentId: string) => Promise<boolean> | void;
  onMarkAppointmentPaid: (appointmentId: string, amount?: number, paymentNote?: string) => Promise<boolean> | void;
  onRescheduleAppointment: (appointmentId: string, date: string, employeeId: string, startTime: string, endTime: string) => Promise<boolean> | void;
};

function DateGroupedCalendar({
  messages,
  dates,
  focusedDate,
  businessDayBlocks,
  services,
  employees,
  allAppointments,
  appointments,
  onDateClick,
  onDeleteAppointment,
  onMarkAppointmentNoShow,
  onMarkAppointmentPaid,
  onRescheduleAppointment
}: DateGroupedCalendarProps) {
  const focusedDateRef = useRef<HTMLDivElement>(null);
  const todayDate = getTodayDateValue();

  useEffect(() => {
    focusedDateRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center"
    });
  }, [focusedDate]);

  return (
    <div className="max-w-full min-w-0 overflow-x-auto">
      <div className="flex min-h-[440px] min-w-0 snap-x snap-mandatory items-stretch gap-3 p-5">
        {dates.map((date) => {
          const dayAppointments = appointments.filter((appointment) => appointment.date === date);
          const isFocused = focusedDate === date;
          const isToday = todayDate === date;
          const dayBlock = getDateBlock(date, businessDayBlocks);

          return (
            <div
              key={date}
              ref={isFocused ? focusedDateRef : undefined}
              className={cx(
                "flex h-full w-[86vw] shrink-0 snap-start flex-col rounded-lg border p-4 sm:w-[28rem] lg:w-[32rem]",
                isToday ? "border-brand bg-surface-strong" : "border-subtle bg-input"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onDateClick(date)}
                  className="cursor-pointer text-left font-bold capitalize text-primary hover:text-brand-strong"
                >
                  {getDateLabel(date)}
                </button>
                <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted">
                  {dayBlock ? <Badge tone="warning">{messages.calendar.closedDayShort}</Badge> : null}
                  <span>{dayAppointments.length} {messages.calendar.appointments}</span>
                </span>
              </div>
              {dayBlock ? (
                <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-xs font-semibold text-warning">
                  {dayBlock.reason}
                </p>
              ) : null}
              <div className="mt-3 grid flex-1 content-start gap-2">
                {dayAppointments.length > 0 ? dayAppointments.map((appointment) => {
                  const employee = employees.find((item) => item.id === appointment.employeeId);
                  const service = services.find((item) => item.id === appointment.serviceId);

                  return (
                    <AppointmentCard
                      key={appointment.id}
                      messages={messages}
                      appointment={appointment}
                      employee={employee}
                      service={service}
                      serviceName={service?.name}
                      employeeName={employee?.name}
                      employees={employees}
                      appointments={allAppointments}
                      businessDayBlocks={businessDayBlocks}
                      onDeleteAppointment={onDeleteAppointment}
                      onMarkAppointmentNoShow={onMarkAppointmentNoShow}
                      onMarkAppointmentPaid={onMarkAppointmentPaid}
                      onRescheduleAppointment={onRescheduleAppointment}
                    />
                  );
                }) : <p className="text-sm text-muted">{messages.calendar.noAppointments}</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type AppointmentCardProps = {
  defaultOpen?: boolean;
  renderTrigger?: (open: () => void) => ReactNode;
  onModalStateChange?: (isOpen: boolean) => void;
  messages: Messages;
  appointment: Appointment;
  employee?: Employee;
  service?: Service;
  serviceName?: string;
  employeeName?: string;
  variant?: "calendar" | "dashboardRow" | "action";
  employees: Employee[];
  appointments: Appointment[];
  businessDayBlocks?: BusinessDayBlock[];
  onDeleteAppointment: (appointmentId: string, cancellationReason: string) => Promise<boolean> | void;
  onMarkAppointmentNoShow: (appointmentId: string) => Promise<boolean> | void;
  onMarkAppointmentPaid: (appointmentId: string, amount?: number, paymentNote?: string) => Promise<boolean> | void;
  onRescheduleAppointment: (appointmentId: string, date: string, employeeId: string, startTime: string, endTime: string) => Promise<boolean> | void;
};

export function AppointmentCard({
  defaultOpen = false,
  renderTrigger,
  onModalStateChange,
  messages,
  appointment,
  employee,
  service,
  serviceName,
  employeeName,
  variant = "calendar",
  employees,
  appointments,
  businessDayBlocks = [],
  onDeleteAppointment,
  onMarkAppointmentNoShow,
  onMarkAppointmentPaid,
  onRescheduleAppointment
}: AppointmentCardProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [isCancellationOpen, setIsCancellationOpen] = useState(false);
  const hasOpenModal = isOpen || isPaymentOpen || isRescheduling || isCancellationOpen;
  useEffect(() => {
    if (!onModalStateChange) return;
    if (hasOpenModal) { onModalStateChange(true); return; }
    const timeout = window.setTimeout(() => onModalStateChange(false), getModalFadeDuration());
    return () => window.clearTimeout(timeout);
  }, [hasOpenModal, onModalStateChange]);
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancellationError, setCancellationError] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState(appointment.date);
  const [rescheduleMonthDate, setRescheduleMonthDate] = useState(getMonthDateKey(appointment.date));
  const [rescheduleEmployeeId, setRescheduleEmployeeId] = useState(appointment.employeeId);
  const [rescheduleSlotKey, setRescheduleSlotKey] = useState(`${appointment.startTime}-${appointment.endTime}`);
  const [loadingAction, setLoadingAction] = useState<"paid" | "cancel" | "noShow" | "reschedule" | null>(null);
  const appointmentToneClass = employee ? appointmentToneClasses[employee.color] ?? appointmentToneClasses["employee-blue"] : "border-brand bg-brand-soft";
  const isHistoricalAppointment = appointment.appointmentStatus === "cancelled" || appointment.appointmentStatus === "rescheduled";
  const sourceLabel = messages.calendar.sources[getAppointmentSourceMessageKey(appointment.source)];
  const displayStatus = getAppointmentDisplayStatus(appointment, messages);
  const canCancelAppointment = canCancelAppointmentFromModal(appointment, service);
  const canMarkPaid = appointment.appointmentStatus === "scheduled" && appointment.paymentStatus === "pending";
  const canOpenReschedule = appointment.appointmentStatus === "scheduled";
  const canMarkNoShow = (
    appointment.source !== "walk_in" &&
    appointment.paymentStatus !== "paid" &&
    appointment.appointmentStatus === "scheduled" &&
    hasAppointmentStarted(appointment)
  );
  const availableRescheduleMonthSlots = service
    ? getRescheduleSlotsForMonth(service, employees, appointments, appointment, rescheduleMonthDate, businessDayBlocks)
    : [];
  const availableRescheduleSlots = service
    ? availableRescheduleMonthSlots.filter((slot) => slot.date === rescheduleDate)
    : [];
  const selectedRescheduleSlot = availableRescheduleSlots.find((slot) => getSlotKey(slot) === rescheduleSlotKey) ?? null;
  const availableRescheduleEmployees = service
    ? getRescheduleEmployeesForSlot(service, employees, selectedRescheduleSlot)
    : [];
  const canReschedule = Boolean(
    service &&
    rescheduleDate &&
    rescheduleEmployeeId &&
    selectedRescheduleSlot &&
    availableRescheduleEmployees.some((item) => item.id === rescheduleEmployeeId)
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setIsRescheduling(false);
      setRescheduleDate(appointment.date);
      setRescheduleMonthDate(getMonthDateKey(appointment.date));
      setRescheduleEmployeeId(appointment.employeeId);
      setRescheduleSlotKey(`${appointment.startTime}-${appointment.endTime}`);
    }
  }, [appointment.date, appointment.employeeId, appointment.endTime, appointment.startTime, isOpen]);

  async function deleteAppointment() {
    const trimmedReason = cancellationReason.trim();

    if (!trimmedReason) {
      setCancellationError(messages.calendar.cancellationReasonRequired);
      return;
    }

    setLoadingAction("cancel");
    try {
      const didDelete = await onDeleteAppointment(appointment.id, trimmedReason);

      if (didDelete !== false) {
        setIsOpen(false);
        setIsCancellationOpen(false);
        setCancellationReason("");
        setCancellationError("");
      }
    } finally {
      setLoadingAction(null);
    }
  }

  function openCancellationModal() {
    setCancellationError("");
    setIsOpen(false);
    setIsCancellationOpen(true);
  }

  function returnToAppointmentDetails() {
    if (loadingAction !== null) {
      return;
    }

    setIsCancellationOpen(false);
    setCancellationError("");
    setIsOpen(true);
  }

  async function markAppointmentPaid(amount: number, paymentNote?: string) {
    setLoadingAction("paid");
    try {
      const didMarkPaid = await onMarkAppointmentPaid(appointment.id, amount, paymentNote);

      if (didMarkPaid !== false) {
        setIsOpen(false);
        setIsPaymentOpen(false);
      }
      return didMarkPaid;
    } finally {
      setLoadingAction(null);
    }
  }

  async function markAppointmentNoShow() {
    setLoadingAction("noShow");
    try {
      const didMarkNoShow = await onMarkAppointmentNoShow(appointment.id);

      if (didMarkNoShow !== false) {
        setIsOpen(false);
      }
    } finally {
      setLoadingAction(null);
    }
  }

  async function rescheduleAppointment() {
    if (!selectedRescheduleSlot) {
      return;
    }

    setLoadingAction("reschedule");
    try {
      const didReschedule = await onRescheduleAppointment(
        appointment.id,
        rescheduleDate,
        rescheduleEmployeeId,
        selectedRescheduleSlot.startTime,
        selectedRescheduleSlot.endTime
      );

      if (didReschedule !== false) {
        setIsOpen(false);
      }
    } finally {
      setLoadingAction(null);
    }
  }

  function updateRescheduleDate(date: string) {
    setRescheduleDate(date);
    setRescheduleMonthDate(getMonthDateKey(date));

    if (!service) {
      setRescheduleSlotKey("");
      setRescheduleEmployeeId("");
      return;
    }

    const nextSlots = getRescheduleSlotsForMonth(
      service,
      employees,
      appointments,
      appointment,
      getMonthDateKey(date),
      businessDayBlocks
    ).filter((slot) => slot.date === date);
    const nextSlotKey = nextSlots.some((slot) => getSlotKey(slot) === rescheduleSlotKey)
      ? rescheduleSlotKey
      : getSlotKey(nextSlots[0]);
    const nextSlot = nextSlots.find((slot) => getSlotKey(slot) === nextSlotKey) ?? null;
    const nextEmployees = getRescheduleEmployeesForSlot(service, employees, nextSlot);
    const nextEmployeeId = nextEmployees.some((item) => item.id === rescheduleEmployeeId)
      ? rescheduleEmployeeId
      : nextEmployees[0]?.id ?? "";

    setRescheduleSlotKey(nextSlotKey);
    setRescheduleEmployeeId(nextEmployeeId);
  }

  function moveRescheduleMonth(direction: "previous" | "next") {
    const currentDate = new Date(`${rescheduleMonthDate}T12:00:00`);
    currentDate.setMonth(currentDate.getMonth() + (direction === "next" ? 1 : -1), 1);
    setRescheduleMonthDate(currentDate.toISOString().slice(0, 10));
  }

  function updateRescheduleSlot(slotKey: string) {
    setRescheduleSlotKey(slotKey);

    if (!service) {
      setRescheduleEmployeeId("");
      return;
    }

    const nextSlot = availableRescheduleSlots.find((slot) => getSlotKey(slot) === slotKey) ?? null;
    const nextEmployees = getRescheduleEmployeesForSlot(service, employees, nextSlot);
    const nextEmployeeId = nextEmployees.some((item) => item.id === rescheduleEmployeeId)
      ? rescheduleEmployeeId
      : nextEmployees[0]?.id ?? "";

    setRescheduleEmployeeId(nextEmployeeId);
  }

  const trigger = renderTrigger ? renderTrigger(() => setIsOpen(true)) : variant === "action" ? (
    <Button size="icon" variant="ghost" aria-label={`${messages.calendar.appointmentDetails}: ${appointment.customerName}`} title={messages.calendar.appointmentDetails} className="text-brand-strong" onClick={() => setIsOpen(true)}><FiEye aria-hidden="true" /></Button>
  ) : variant === "dashboardRow" ? (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className={cx(
        "grid min-h-12 w-full cursor-pointer grid-cols-[1.2fr_1fr_1fr_0.9fr_0.8fr] items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm shadow-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
        isHistoricalAppointment ? "border-subtle bg-shell hover:bg-input" : "border-subtle bg-surface hover:bg-brand-soft"
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <span className={cx("truncate font-semibold text-primary", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>{appointment.customerName}</span>
      </span>
      <span className={cx("flex min-w-0 items-center truncate text-muted", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>{serviceName}</span>
      <span className={cx("flex min-w-0 items-center truncate text-muted", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>{employeeName}</span>
      <span className={cx("flex items-center whitespace-nowrap text-muted", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>{appointment.startTime} - {appointment.endTime}</span>
      <span className="flex min-w-0 items-center">
        <Badge tone={displayStatus.tone} className="justify-center text-center leading-tight">
          {displayStatus.label}
        </Badge>
      </span>
    </button>
  ) : (
    <button
      type="button"
      onClick={() => setIsOpen(true)}
      className={cx(
        "w-full cursor-pointer rounded-lg border p-3 text-left transition duration-200 hover:-translate-y-0.5 hover:bg-brand-soft hover:shadow-md",
        isHistoricalAppointment ? "border-subtle bg-shell hover:bg-input" : appointmentToneClass
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={cx("truncate text-sm font-bold text-primary", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>{appointment.customerName}</p>
        <span className="shrink-0 text-xs font-bold text-muted">{sourceLabel}</span>
      </div>
      <p className={cx("mt-1 text-xs text-muted", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>
        {[serviceName, employeeName].filter(Boolean).join(" - ")}
      </p>
      <p className={cx("mt-3 text-xs font-semibold text-brand-strong", isHistoricalAppointment ? "opacity-55 grayscale" : "")}>
        {appointment.startTime} - {appointment.endTime}
      </p>
      <Badge tone={displayStatus.tone} className="mt-3">
        {displayStatus.label}
      </Badge>
    </button>
  );

  return (
    <>
      {trigger}

      <Modal isOpen={isOpen} className="max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted">{messages.calendar.appointmentDetails}</p>
            <h2 className="mt-2 text-2xl font-bold text-primary">{appointment.customerName}</h2>
            <p className="mt-1 text-sm text-muted">
              {[serviceName, employeeName].filter(Boolean).join(" - ")}
            </p>
            <p className="mt-3 text-sm font-bold text-muted">{sourceLabel}</p>
          </div>
          <Button
            size="icon"
            variant="ghost"
            aria-label={messages.actions.cancel}
            onClick={() => setIsOpen(false)}
          >
            <FiX />
          </Button>
        </div>

        <div className="mt-5 grid gap-3 rounded-xl border border-subtle bg-input p-4 text-sm">
          <AppointmentDetail icon={<FiDollarSign />} label={messages.calendar.paymentAmount} value={new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" }).format(appointment.revenue)} />
          {appointment.paymentNote ? <AppointmentDetail icon={<FiMessageSquare />} label={messages.calendar.paymentAdditionalInfo} value={appointment.paymentNote} /> : null}
          <AppointmentDetail icon={<FiMail />} label={messages.calendar.customerEmail} value={appointment.customerEmail || "-"} />
          <AppointmentDetail icon={<FiPhone />} label={messages.calendar.customerPhone} value={formatPhoneForDisplay(appointment.customerPhone)} />
          {(appointment.customFieldResponses ?? []).filter((field) => field.label.trim()).map((field) => (
            <AppointmentDetail
              key={field.id}
              icon={<FiUser />}
              label={`${messages.calendar.additionalDetails} · ${field.label}`}
              value={field.value || "-"}
            />
          ))}
          <AppointmentDetail icon={<FiUser />} label={messages.calendar.professional} value={employeeName || "-"} />
          <AppointmentDetail icon={<FiCalendar />} label={messages.calendar.dateAndTime} value={`${getDateLabel(appointment.date)} · ${appointment.startTime} - ${appointment.endTime}`} />
          <AppointmentDetail
            icon={<FiCheck />}
            label={messages.calendar.appointmentStatus}
            value={messages.appointmentStatuses[appointment.appointmentStatus]}
          />
          <AppointmentDetail
            icon={<FiCheck />}
            label={messages.calendar.paymentStatus}
            value={messages.paymentStatuses[appointment.paymentStatus]}
          />
        </div>

        {isRescheduling ? (
          <div className="mt-5 grid gap-4 rounded-xl border border-brand/25 bg-brand-soft p-4">
            <div>
              <h3 className="text-sm font-bold text-brand-strong">{messages.calendar.rescheduleTitle}</h3>
              <p className="mt-1 text-sm text-muted">{messages.calendar.rescheduleDescription}</p>
            </div>
            <RescheduleDatePicker
              availableSlots={availableRescheduleMonthSlots}
              businessDayBlocks={businessDayBlocks}
              messages={messages}
              monthDate={rescheduleMonthDate}
              selectedDate={rescheduleDate}
              onMonthChange={moveRescheduleMonth}
              onSelectDate={updateRescheduleDate}
            />
            <SelectField
              label={messages.calendar.newTime}
              name={`reschedule-time-${appointment.id}`}
              value={rescheduleSlotKey}
              disabled={availableRescheduleSlots.length === 0}
              required
              options={
                availableRescheduleSlots.length > 0
                  ? availableRescheduleSlots.map((slot) => ({
                    value: getSlotKey(slot),
                    label: `${slot.startTime} - ${slot.endTime}`
                  }))
                  : [{ value: "", label: messages.calendar.noTimeAvailable, disabled: true }]
              }
              onChange={(event) => updateRescheduleSlot(event.target.value)}
            />
            <SelectField
              label={messages.calendar.chooseProfessional}
              name={`reschedule-employee-${appointment.id}`}
              value={rescheduleEmployeeId}
              disabled={!selectedRescheduleSlot || availableRescheduleEmployees.length === 0}
              required
              options={
                availableRescheduleEmployees.length > 0
                  ? availableRescheduleEmployees.map((item) => ({ value: item.id, label: item.name }))
                  : [{ value: "", label: messages.calendar.noProfessionalAvailable, disabled: true }]
              }
              onChange={(event) => setRescheduleEmployeeId(event.target.value)}
            />
          </div>
        ) : null}

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {isRescheduling ? (
            <>
              <Button
                variant="secondary"
                disabled={loadingAction !== null}
                className="w-full"
                onClick={() => setIsRescheduling(false)}
              >
                {messages.actions.cancel}
              </Button>
              <Button
                icon={<FiCalendar />}
                isLoading={loadingAction === "reschedule"}
                disabled={loadingAction !== null || !canReschedule}
                className="w-full whitespace-nowrap"
                onClick={() => void rescheduleAppointment()}
              >
                {messages.calendar.confirmReschedule}
              </Button>
            </>
          ) : (
            <>
              {appointment.paymentStatus === "pending" ? (
                <Button
                  variant="secondary"
                  icon={<FiCheck />}
                  isLoading={loadingAction === "paid"}
                  disabled={loadingAction !== null || !canMarkPaid}
                  className="w-full whitespace-nowrap !border-success !bg-success px-3 !text-white hover:!bg-success-soft hover:!text-success"
                  onClick={() => { setIsOpen(false); setIsPaymentOpen(true); }}
                >
                  {messages.calendar.markAsPaid}
                </Button>
              ) : (
                <Button variant="secondary" icon={<FiCheck />} disabled className="w-full">
                  {messages.calendar.paymentPaid}
                </Button>
              )}
              <Button
                variant="secondary"
                icon={<FiCalendar />}
                disabled={loadingAction !== null || !canOpenReschedule}
                className="w-full"
                onClick={() => setIsRescheduling(true)}
              >
                {messages.calendar.reschedule}
              </Button>
              <Button
                variant="danger"
                icon={<FiTrash2 />}
                disabled={loadingAction !== null || !canCancelAppointment}
                className="w-full sm:col-span-2"
                onClick={openCancellationModal}
              >
                {messages.calendar.cancelAppointment}
              </Button>
              {appointment.source !== "walk_in" ? (
                <Button
                  variant="secondary"
                  icon={<FiUserX />}
                  isLoading={loadingAction === "noShow"}
                  disabled={loadingAction !== null || !canMarkNoShow}
                  className="w-full sm:col-span-2"
                  onClick={() => void markAppointmentNoShow()}
                >
                  {appointment.appointmentStatus === "no_show" ? messages.calendar.noShowMarked : messages.calendar.markNoShow}
                </Button>
              ) : null}
            </>
          )}
        </div>
      </Modal>

      <ModalPresence>{isPaymentOpen ? <AppointmentPaymentModal amount={appointment.revenue} messages={messages} onClose={() => { setIsPaymentOpen(false); setIsOpen(true); }} onConfirm={markAppointmentPaid} /> : null}</ModalPresence>

      <Modal isOpen={isCancellationOpen}>
        <div className="grid gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted">{messages.calendar.cancelAppointment}</p>
              <h2 className="mt-2 text-2xl font-bold text-primary">{messages.calendar.cancelAppointmentTitle}</h2>
            </div>
            <Button
              size="icon"
              variant="ghost"
              aria-label={messages.actions.cancel}
              disabled={loadingAction !== null}
              onClick={returnToAppointmentDetails}
            >
              <FiX />
            </Button>
          </div>

          <TextAreaField
            label={messages.calendar.cancellationReason}
            name={`cancellation-reason-${appointment.id}`}
            placeholder={messages.calendar.cancellationReasonPlaceholder}
            value={cancellationReason}
            required
            onChange={(event) => {
              setCancellationReason(event.target.value);
              setCancellationError("");
            }}
          />

          {cancellationError ? (
            <p className="rounded-lg border border-danger bg-danger-soft p-3 text-sm font-semibold text-danger">
              {cancellationError}
            </p>
          ) : null}

          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="secondary" disabled={loadingAction !== null} onClick={returnToAppointmentDetails}>
              {messages.actions.cancel}
            </Button>
            <Button
              variant="danger"
              icon={<FiTrash2 />}
              isLoading={loadingAction === "cancel"}
              onClick={() => void deleteAppointment()}
            >
              {messages.calendar.confirmCancellation}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

function AppointmentDetail({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 text-brand-strong" aria-hidden="true">{icon}</span>
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.08em] text-muted">{label}</p>
        <p className="mt-1 break-words font-semibold text-primary">{value}</p>
      </div>
    </div>
  );
}

function RescheduleDatePicker({
  availableSlots,
  businessDayBlocks,
  messages,
  monthDate,
  selectedDate,
  onMonthChange,
  onSelectDate
}: {
  availableSlots: { date: string }[];
  businessDayBlocks: BusinessDayBlock[];
  messages: Messages;
  monthDate: string;
  selectedDate: string;
  onMonthChange: (direction: "previous" | "next") => void;
  onSelectDate: (date: string) => void;
}) {
  const todayDate = getTodayDateValue();
  const availableDates = new Set(availableSlots.map((slot) => slot.date));
  const monthDays = getMonthGridDates(monthDate);
  const monthLabel = capitalizeFirstLetter(new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric"
  }).format(new Date(`${monthDate}T12:00:00`)));
  const weekdayLabels = ["D", "L", "M", "M", "J", "V", "S"];

  return (
    <div className="rounded-xl border border-subtle bg-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-primary">{messages.calendar.newDate}</p>
        <div className="flex items-center gap-2">
          <Button
            aria-label={messages.calendar.previousPeriod}
            icon={<FiChevronLeft />}
            size="icon"
            variant="ghost"
            onClick={() => onMonthChange("previous")}
          />
          <p className="min-w-36 text-center text-sm font-semibold capitalize text-primary">{monthLabel}</p>
          <Button
            aria-label={messages.calendar.nextPeriod}
            icon={<FiChevronRight />}
            size="icon"
            variant="ghost"
            onClick={() => onMonthChange("next")}
          />
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-bold uppercase text-muted">
        {weekdayLabels.map((label, index) => (
          <span key={`${label}-${index}`}>{label}</span>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {monthDays.map((date, index) => {
          if (!date) {
            return <span key={`empty-${index}`} className="aspect-square" />;
          }

          const isBlocked = isDateBlocked(date, businessDayBlocks);
          const isAvailable = availableDates.has(date);
          const isDisabled = date < todayDate || isBlocked || !isAvailable;
          const isSelected = selectedDate === date;

          return (
            <button
              key={date}
              type="button"
              disabled={isDisabled}
              title={isBlocked ? messages.calendar.closedDay : isAvailable ? messages.calendar.newDate : messages.calendar.noTimeAvailable}
              className={cx(
                "aspect-square rounded-lg border text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                isSelected ? "border-brand bg-brand-soft text-brand-strong" : "border-subtle bg-input text-primary",
                isDisabled ? "cursor-not-allowed opacity-35" : "cursor-pointer hover:border-brand hover:bg-brand-soft hover:text-brand-strong",
                isBlocked ? "bg-warning-soft text-warning" : ""
              )}
              onClick={() => onSelectDate(date)}
            >
              {Number(date.slice(-2))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function getRescheduleSlotsForMonth(
  service: Service,
  employees: Employee[],
  appointments: Appointment[],
  appointment: Appointment,
  monthDate: string,
  businessDayBlocks: BusinessDayBlock[]
) {
  return getAvailableSlotsForEmployees(
    service,
    employees.filter((employee) => !employee.isArchived && employee.isVisible && service.employeeIds.includes(employee.id)),
    appointments.filter((item) => item.id !== appointment.id),
    new Date(`${monthDate}T12:00:00`),
    appointment.partySize,
    new Date(),
    businessDayBlocks
  );
}

function getRescheduleEmployeesForSlot(
  service: Service,
  employees: Employee[],
  slot: { employeeAvailability: { employeeId: string }[] } | null
) {
  if (!slot) {
    return [];
  }

  const availableEmployeeIds = new Set(slot.employeeAvailability.map((item) => item.employeeId));

  return employees.filter((employee) => (
    !employee.isArchived &&
    employee.isVisible &&
    service.employeeIds.includes(employee.id) &&
    availableEmployeeIds.has(employee.id)
  ));
}

function getSlotKey(slot?: { endTime: string; startTime: string }) {
  return slot ? `${slot.startTime}-${slot.endTime}` : "";
}

function getAppointmentSourceMessageKey(source: Appointment["source"]) {
  return source === "walk_in" ? "walkIn" : source;
}

function getAppointmentDisplayStatus(appointment: Appointment, messages: Messages) {
  if (appointment.appointmentStatus === "cancelled") {
    return { label: messages.appointmentDisplayStatuses.cancelled, tone: "danger" as const };
  }

  if (appointment.appointmentStatus === "rescheduled") {
    return { label: messages.appointmentDisplayStatuses.rescheduled, tone: "info" as const };
  }

  if (appointment.appointmentStatus === "no_show") {
    return { label: messages.appointmentDisplayStatuses.noShow, tone: "neutral" as const };
  }

  if (appointment.appointmentStatus === "completed") {
    return { label: messages.appointmentDisplayStatuses.completed, tone: "success" as const };
  }

  if (appointment.paymentStatus === "paid") {
    return { label: messages.appointmentDisplayStatuses.confirmed, tone: "success" as const };
  }

  return { label: messages.appointmentDisplayStatuses.paymentPending, tone: "warning" as const };
}

function canCancelAppointmentFromModal(appointment: Appointment, service?: Service) {
  if (appointment.appointmentStatus === "cancelled" || appointment.appointmentStatus === "rescheduled") {
    return false;
  }

  if (appointment.source === "walk_in") {
    return true;
  }

  if (!service) {
    return false;
  }

  const startsAt = new Date(`${appointment.date}T${appointment.startTime}:00`);
  const cancelUntil = getCancellationDeadline(startsAt, service.cancellationLeadMinutes);

  return Date.now() <= startsAt.getTime() && Date.now() <= cancelUntil.getTime();
}

function hasAppointmentStarted(appointment: Appointment) {
  return Date.now() >= new Date(`${appointment.date}T${appointment.startTime}:00`).getTime();
}

function MonthCalendar({
  messages,
  dates,
  employees,
  appointments,
  businessDayBlocks,
  focusedDate,
  onDateClick
}: {
  messages: Messages;
  dates: Array<string | null>;
  employees: Employee[];
  appointments: Appointment[];
  businessDayBlocks: BusinessDayBlock[];
  focusedDate: string;
  onDateClick: (date: string) => void;
}) {
  const todayDate = getTodayDateValue();

  return (
    <div className="max-w-full min-w-0 overflow-x-auto">
      <div className="min-w-[980px]">
        <div className="grid grid-cols-7 border-b border-subtle bg-surface-strong">
          {monthWeekdayLabels.map((label) => (
            <div key={label} className="px-3 py-2 text-xs font-bold uppercase tracking-[0.08em] text-muted">
              {label}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-px bg-subtle p-px">
          {dates.map((date, index) => {
            if (!date) {
              return <div key={`empty-${index}`} className="min-h-28 bg-surface-strong" aria-hidden="true" />;
            }

            const dayAppointments = appointments.filter((appointment) => appointment.date === date);
            const dayEmployees = getDayAppointmentEmployees(dayAppointments, employees);
            const visibleDayEmployees = dayEmployees.slice(0, 5);
            const hiddenEmployeeCount = Math.max(dayEmployees.length - visibleDayEmployees.length, 0);
            const timeRanges = getDayEmployeeScheduleRanges(date, dayEmployees);
            const visibleTimeRanges = timeRanges.slice(0, 2);
            const hiddenTimeRangeCount = Math.max(timeRanges.length - visibleTimeRanges.length, 0);
            const isFocused = focusedDate === date;
            const isToday = todayDate === date;
            const isBlocked = isDateBlocked(date, businessDayBlocks);

            return (
              <button
                key={date}
                type="button"
                onClick={() => onDateClick(date)}
                className={cx(
                  "min-h-28 cursor-pointer p-3 text-left transition-all hover:bg-surface-strong",
                  isBlocked ? "bg-warning-soft" : isToday ? "bg-surface-strong shadow-inner" : "bg-surface",
                  isFocused ? "ring-2 ring-brand ring-inset" : ""
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold text-primary">{Number(date.slice(-2))}</p>
                  {isBlocked ? <Badge tone="warning">{messages.calendar.closedDayShort}</Badge> : null}
                </div>
                <p className="mt-6 text-xs font-semibold text-muted">
                  {dayAppointments.length} {messages.calendar.appointments}
                </p>
                {visibleTimeRanges.length > 0 ? (
                  <p className="mt-2 text-xs font-semibold text-muted-strong">
                    {visibleTimeRanges.join(" · ")}
                    {hiddenTimeRangeCount > 0 ? ` +${hiddenTimeRangeCount}` : ""}
                  </p>
                ) : null}
                {visibleDayEmployees.length > 0 ? (
                  <div className="mt-3 flex items-center gap-1.5">
                    {visibleDayEmployees.map((employee) => (
                      <span
                        key={employee.id}
                        className={cx("h-2.5 w-2.5 rounded-full ring-2 ring-surface", employeeDotClasses[employee.color] ?? employeeDotClasses["employee-blue"])}
                        title={employee.name}
                      />
                    ))}
                    {hiddenEmployeeCount > 0 ? (
                      <span className="text-xs font-bold text-muted">+{hiddenEmployeeCount}</span>
                    ) : null}
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function getDayAppointmentEmployees(dayAppointments: Appointment[], employees: Employee[]) {
  const employeeIds = new Set(dayAppointments.map((appointment) => appointment.employeeId));

  return employees.filter((employee) => employeeIds.has(employee.id));
}

function getDayCalendarHourLabels(appointments: Appointment[]) {
  const appointmentHours = appointments.map((appointment) => `${appointment.startTime.slice(0, 2)}:00`);
  const defaultHours = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00", "17:00"];

  return Array.from(new Set([...defaultHours, ...appointmentHours])).sort((left, right) => left.localeCompare(right));
}

function hasEmployeeAppointmentInDates(employeeId: string, appointments: Appointment[]) {
  return appointments.some((appointment) => appointment.employeeId === employeeId);
}

function getDayEmployeeScheduleRanges(date: string, dayEmployees: Employee[]) {
  if (dayEmployees.length === 0) {
    return [];
  }

  const dayKey = getDayKeyForDate(date);
  const mergedRanges = dayEmployees
    .flatMap((employee) => employee.schedule[dayKey] ?? [])
    .map((range) => ({
      startTime: range.start,
      endTime: range.end
    }))
    .sort((left, right) => left.startTime.localeCompare(right.startTime))
    .reduce<Array<{ startTime: string; endTime: string }>>((ranges, scheduleRange) => {
      const previousRange = ranges[ranges.length - 1];

      if (previousRange && scheduleRange.startTime <= previousRange.endTime) {
        previousRange.endTime = scheduleRange.endTime > previousRange.endTime
          ? scheduleRange.endTime
          : previousRange.endTime;
        return ranges;
      }

      ranges.push({ ...scheduleRange });
      return ranges;
    }, []);

  return mergedRanges.map((range) => `${range.startTime} - ${range.endTime}`);
}

function EmptyCalendar({ messages }: { messages: Messages }) {
  return (
    <div className="grid min-h-[420px] place-items-center p-8 text-center">
      <p className="max-w-sm text-sm text-muted">{messages.calendar.noAppointments}</p>
    </div>
  );
}

function BlockedDayEmpty({ dayBlock, messages }: { dayBlock: BusinessDayBlock; messages: Messages }) {
  return (
    <div className="grid min-h-[420px] place-items-center p-8 text-center">
      <div className="max-w-sm rounded-xl border border-subtle bg-warning-soft p-5">
        <p className="text-sm font-bold text-warning">{messages.calendar.closedDay}</p>
        <p className="mt-2 text-sm text-muted">{dayBlock.reason}</p>
      </div>
    </div>
  );
}

function getDateBlock(date: string, dayBlocks: BusinessDayBlock[]) {
  return dayBlocks.find((block) => !block.employeeId && date >= block.startsOn && date <= block.endsOn) ?? null;
}

function getSafeFocusedDate(focusedDate: string) {
  const candidate = new Date(`${focusedDate}T12:00:00`);

  if (Number.isNaN(candidate.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }

  return focusedDate;
}

function getTodayDateValue() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getWeekDates(focusedDate: string) {
  const currentDate = new Date(`${focusedDate}T12:00:00`);
  const dayOfWeek = currentDate.getDay();
  const startDate = new Date(currentDate);
  startDate.setDate(currentDate.getDate() - dayOfWeek);

  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(startDate);
    date.setDate(startDate.getDate() + index);
    return date.toISOString().slice(0, 10);
  });
}

function getMonthDates(focusedDate: string) {
  const currentDate = new Date(`${focusedDate}T12:00:00`);
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  return Array.from({ length: daysInMonth }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    return `${year}-${String(month + 1).padStart(2, "0")}-${day}`;
  });
}

function getMonthGridDates(monthDate: string) {
  const monthDates = getMonthDates(monthDate);
  const firstDate = new Date(`${monthDates[0]}T12:00:00`);
  const leadingEmptyDays = firstDate.getDay();

  return [
    ...Array.from<string | null>({ length: leadingEmptyDays }).fill(null),
    ...monthDates
  ];
}

function getMonthDateKey(date: string) {
  return `${date.slice(0, 7)}-01`;
}

function getPeriodLabel(focusedDate: string, mode: CalendarMode) {
  const date = new Date(`${focusedDate}T12:00:00`);

  if (mode === "day") {
    return getDateLabel(focusedDate);
  }

  if (mode === "week") {
    const weekDates = getWeekDates(focusedDate);
    const start = new Date(`${weekDates[0]}T12:00:00`);
    const end = new Date(`${weekDates[6]}T12:00:00`);

    return `${new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" }).format(start)} - ${new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" }).format(end)}`;
  }

  return capitalizeFirstLetter(new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric"
  }).format(date));
}

function capitalizeFirstLetter(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatPhoneForDisplay(value: string) {
  const compactValue = value.replace(/\s+/g, "");

  return compactValue || "-";
}
