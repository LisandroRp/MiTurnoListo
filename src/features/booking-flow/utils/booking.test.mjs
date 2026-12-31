import assert from "node:assert/strict";
import test from "node:test";

import { resolveSlotStaff, getAvailableSlotsForEmployee, getAvailableSlotsForEmployees, isDateBlocked, isTimeRangeBlocked, sanitizePublicDayBlocks } from "./booking.ts";

function createService(overrides = {}) {
  return {
    id: "service-1",
    name: "Consultation",
    description: "",
    price: 100,
    capacity: 1,
    deposit: 0,
    durationMinutes: 30,
    paymentMethod: "cash",
    isVisible: true,
    isArchived: false,
    reservationLeadMinutes: 0,
    cancellationLeadMinutes: 1440,
    schedule: createSchedule({ monday: [{ id: "service-monday-1", start: "09:00", end: "10:00" }] }),
    employeeIds: ["employee-1"],
    addons: [],
    ...overrides
  };
}

function createEmployee() {
  return {
    id: "employee-1",
    name: "Jane Doe",
    role: "Professional",
    description: "",
    imageUrl: "",
    color: "employee-coral",
    initials: "JD",
    isVisible: true,
    isArchived: false,
    schedule: createSchedule({ monday: [{ id: "employee-monday-1", start: "09:00", end: "10:00" }] })
  };
}

function createSchedule(overrides = {}) {
  return {
    monday: [],
    tuesday: [],
    wednesday: [],
    thursday: [],
    friday: [],
    saturday: [],
    sunday: [],
    ...overrides
  };
}

test("getAvailableSlotsForEmployee splits ranges when service duration is defined", () => {
  const slots = getAvailableSlotsForEmployee(
    createService({ durationMinutes: 30 }),
    createEmployee(),
    [],
    new Date("2026-08-03T12:00:00"),
    1,
    new Date("2026-08-01T12:00:00")
  );

  assert.deepEqual(slots.filter((slot) => slot.date === "2026-08-03").map((slot) => `${slot.startTime}-${slot.endTime}`), [
    "09:00-09:30",
    "09:30-10:00"
  ]);
});

test("getAvailableSlotsForEmployees combines capacity across available professionals", () => {
  const firstEmployee = createEmployee();
  const secondEmployee = {
    ...createEmployee(),
    id: "employee-2",
    name: "John Doe",
    initials: "JD"
  };
  const slots = getAvailableSlotsForEmployees(
    createService({ capacity: 2, employeeIds: ["employee-1", "employee-2"] }),
    [firstEmployee, secondEmployee],
    [{
      id: "appointment-1",
      customerName: "",
      customerEmail: "",
      customerPhone: "",
      serviceId: "service-1",
      employeeId: "employee-1",
      date: "2026-08-03",
      startTime: "09:00",
      endTime: "09:30",
      status: "confirmed",
      appointmentStatus: "scheduled",
      paymentStatus: "paid",
      source: "dashboard",
      revenue: 100,
      paymentMethod: "cash",
      partySize: 1
    }],
    new Date("2026-08-03T12:00:00"),
    1,
    new Date("2026-08-01T12:00:00")
  );
  const firstSlot = slots.find((slot) => slot.date === "2026-08-03" && slot.startTime === "09:00");

  assert.equal(firstSlot?.remainingCapacity, 3);
  assert.deepEqual(firstSlot?.employeeAvailability, [
    {
      employeeId: "employee-1",
      remainingCapacity: 1
    },
    {
      employeeId: "employee-2",
      remainingCapacity: 2
    }
  ]);
});

test("getAvailableSlotsForEmployees blocks a professional with overlapping appointments from another service", () => {
  const firstEmployee = createEmployee();
  const secondEmployee = {
    ...createEmployee(),
    id: "employee-2",
    name: "John Doe",
    initials: "JD"
  };
  const slots = getAvailableSlotsForEmployees(
    createService({ capacity: 2, employeeIds: ["employee-1", "employee-2"] }),
    [firstEmployee, secondEmployee],
    [{
      id: "appointment-1",
      customerName: "",
      customerEmail: "",
      customerPhone: "",
      serviceId: "other-service",
      employeeId: "employee-1",
      date: "2026-08-03",
      startTime: "09:00",
      endTime: "09:30",
      status: "confirmed",
      appointmentStatus: "scheduled",
      paymentStatus: "paid",
      source: "dashboard",
      revenue: 100,
      paymentMethod: "cash",
      partySize: 1
    }],
    new Date("2026-08-03T12:00:00"),
    1,
    new Date("2026-08-01T12:00:00")
  );
  const firstSlot = slots.find((slot) => slot.date === "2026-08-03" && slot.startTime === "09:00");

  assert.equal(firstSlot?.remainingCapacity, 2);
  assert.deepEqual(firstSlot?.employeeAvailability, [{
    employeeId: "employee-2",
    remainingCapacity: 2
  }]);
});

test("an employee block removes only that professional from the available slots", () => {
  const secondEmployee = { ...createEmployee(), id: "employee-2", name: "John Doe" };
  const dayBlocks = [{
    id: "block-1",
    startsOn: "2026-08-03",
    endsOn: "2026-08-10",
    reason: "Vacation",
    employeeId: "employee-1"
  }];
  const slots = getAvailableSlotsForEmployees(
    createService({ employeeIds: ["employee-1", "employee-2"] }),
    [createEmployee(), secondEmployee],
    [],
    new Date("2026-08-03T12:00:00"),
    1,
    new Date("2026-08-01T12:00:00"),
    dayBlocks
  );
  const blockedDateSlots = slots.filter((slot) => slot.date === "2026-08-03");

  assert.equal(blockedDateSlots.length, 2);
  assert.deepEqual(blockedDateSlots[0].employeeAvailability, [{ employeeId: "employee-2", remainingCapacity: 1 }]);
  assert.equal(isDateBlocked("2026-08-03", dayBlocks), false);
  assert.equal(isDateBlocked("2026-08-03", dayBlocks, "employee-1"), true);
  assert.equal(isDateBlocked("2026-08-03", dayBlocks, "employee-2"), false);
  assert.equal(isDateBlocked("2026-08-10", dayBlocks, "employee-1"), true);
  assert.equal(isDateBlocked("2026-08-11", dayBlocks, "employee-1"), false);
});

test("a business block removes all professionals from the available slots", () => {
  const dayBlocks = [{
    id: "block-2",
    startsOn: "2026-08-03",
    endsOn: "2026-08-03",
    reason: "Holiday",
    employeeId: null
  }];
  const slots = getAvailableSlotsForEmployees(
    createService({ employeeIds: ["employee-1", "employee-2"] }),
    [createEmployee(), { ...createEmployee(), id: "employee-2" }],
    [],
    new Date("2026-08-03T12:00:00"),
    1,
    new Date("2026-08-01T12:00:00"),
    dayBlocks
  );

  assert.equal(slots.some((slot) => slot.date === "2026-08-03"), false);
  assert.equal(isDateBlocked("2026-08-03", dayBlocks), true);
  assert.equal(isDateBlocked("2026-08-03", dayBlocks, "employee-2"), true);
});

test("public day blocks keep availability data without exposing absence reasons", () => {
  const blocks = [{
    id: "block-3",
    startsOn: "2026-08-03",
    endsOn: "2026-08-10",
    reason: "Private absence details",
    employeeId: "employee-1"
  }];

  assert.deepEqual(sanitizePublicDayBlocks(blocks), [{ ...blocks[0], reason: "" }]);
  assert.equal(blocks[0].reason, "Private absence details");
});

function exceptionalService(overrides = {}) {
  return createService({
    specialAvailability: [{ id: "opening", serviceId: "service-1", date: "2026-08-07", start: "10:00", end: "11:00", employeeIds: ["employee-1"] }],
    ...overrides
  });
}
const exceptionalMonth = new Date("2026-08-01T12:00:00");
const exceptionalNow = new Date("2026-08-01T08:00:00");
const exceptionalSlots = (service = exceptionalService(), employee = createEmployee(), appointments = [], blocks = [], partySize = 1) => getAvailableSlotsForEmployee(service, employee, appointments, exceptionalMonth, partySize, exceptionalNow, blocks);

test("exceptional availability opens both service and employee for one date without modifying weekly schedules", () => {
  const service = exceptionalService();
  const employee = createEmployee();
  const original = JSON.stringify([service.schedule, employee.schedule]);
  const slots = exceptionalSlots(service, employee);
  assert.deepEqual(slots.filter((slot) => slot.date === "2026-08-07").map((slot) => slot.startTime), ["10:00", "10:30"]);
  assert.equal(slots.some((slot) => slot.date === "2026-08-14"), false);
  assert.deepEqual(slots.filter((slot) => slot.date === "2026-08-03").map((slot) => slot.startTime), ["09:00", "09:30"]);
  assert.equal(JSON.stringify([service.schedule, employee.schedule]), original);
  assert.equal(exceptionalSlots(service, { ...employee, id: "employee-2" }).some((slot) => slot.date === "2026-08-07"), false);
  assert.equal(exceptionalSlots(exceptionalService({ employeeIds: [] })).some((slot) => slot.date === "2026-08-07"), false);
});

test("business and selected professional closures take priority over exceptional openings", () => {
  for (const employeeId of [null, "employee-1"]) {
    const blocks = [{ id: "closed", startsOn: "2026-08-07", endsOn: "2026-08-07", employeeId }];
    assert.equal(exceptionalSlots(undefined, undefined, [], blocks).some((slot) => slot.date === "2026-08-07"), false);
  }
  assert.equal(exceptionalSlots(undefined, undefined, [], [{ startsOn: "2026-08-07", endsOn: "2026-08-07", employeeId: "other" }]).filter((slot) => slot.date === "2026-08-07").length, 2);
});

test("exceptional openings respect conflicts, capacity and cancelled appointments", () => {
  const appointment = { id: "existing", serviceId: "other-service", employeeId: "employee-1", date: "2026-08-07", startTime: "10:00", endTime: "10:30", partySize: 1, appointmentStatus: "scheduled" };
  assert.deepEqual(exceptionalSlots(undefined, undefined, [appointment]).filter((slot) => slot.date === appointment.date).map((slot) => slot.startTime), ["10:30"]);
  assert.equal(exceptionalSlots(undefined, undefined, [{ ...appointment, appointmentStatus: "cancelled" }]).filter((slot) => slot.date === appointment.date).length, 2);
  const groupService = exceptionalService({ capacity: 2 });
  const booked = { ...appointment, serviceId: groupService.id };
  assert.equal(exceptionalSlots(groupService, undefined, [booked], [], 2).filter((slot) => slot.date === appointment.date).length, 1);
});

test("overlapping exceptional and weekly hours do not duplicate slots", () => {
  const service = exceptionalService({ schedule: createSchedule({ friday: [{ id: "weekly", start: "09:00", end: "10:30" }] }) });
  const employee = { ...createEmployee(), schedule: createSchedule({ friday: [{ id: "employee-weekly", start: "09:00", end: "10:30" }] }) };
  service.specialAvailability.push({ ...service.specialAvailability[0], id: "second", start: "10:30", end: "11:30" });
  const slots = exceptionalSlots(service, employee).filter((slot) => slot.date === "2026-08-07");
  assert.deepEqual(slots.map((slot) => slot.startTime), ["09:00", "09:30", "10:00", "10:30", "11:00"]);
});


const hourlyBlock = { id: "hours", startsOn: "2026-08-03", endsOn: "2026-08-03", employeeId: "employee-1", startTime: "09:20", endTime: "09:40", reason: "Private" };

test("hour blocks remove partially overlapping slots for only the selected professional and date", () => {
  const service = createService({ employeeIds: ["employee-1", "employee-2"] });
  const first = createEmployee();
  const second = { ...first, id: "employee-2" };
  const slots = getAvailableSlotsForEmployees(service, [first, second], [], new Date("2026-08-01T12:00:00"), 1, new Date("2026-08-01T08:00:00"), [hourlyBlock]);
  assert.deepEqual(slots.filter((slot) => slot.date === "2026-08-03").map((slot) => slot.employeeAvailability.map((availability) => availability.employeeId)), [["employee-2"], ["employee-2"]]);
  assert.ok(slots.filter((slot) => slot.date === "2026-08-10").every((slot) => slot.employeeAvailability.length === 2));
  assert.equal(isDateBlocked(hourlyBlock.startsOn, [hourlyBlock], first.id), false);
});

test("hourly overlap checks preserve adjacent slots and enforce business and full-day blocks", () => {
  const date = hourlyBlock.startsOn;
  for (const [start, end, expected] of [["09:00", "09:20", false], ["09:40", "10:00", false], ["09:00", "09:30", true], ["09:30", "10:00", true], ["09:20", "09:40", true], ["09:00", "10:00", true]]) assert.equal(isTimeRangeBlocked(date, start, end, [hourlyBlock], "employee-1"), expected);
  assert.equal(isTimeRangeBlocked(date, "09:00", "10:00", [hourlyBlock], "employee-2"), false);
  assert.equal(isTimeRangeBlocked(date, "09:00", "10:00", [{ ...hourlyBlock, startTime: null, endTime: null }], "employee-1"), true);
  assert.equal(isTimeRangeBlocked(date, "09:00", "10:00", [{ ...hourlyBlock, employeeId: null, startTime: null, endTime: null }], "employee-2"), true);
  assert.equal(sanitizePublicDayBlocks([hourlyBlock])[0].reason, "");
  assert.equal(sanitizePublicDayBlocks([hourlyBlock])[0].startTime, "09:20");
});

test("hour blocks also filter exceptional openings", () => {
  const slots = exceptionalSlots(exceptionalService(), createEmployee(), [], [{ ...hourlyBlock, startsOn: "2026-08-07", endsOn: "2026-08-07", startTime: "10:00", endTime: "10:30" }]);
  assert.deepEqual(slots.filter((slot) => slot.date === "2026-08-07").map((slot) => slot.startTime), ["10:30"]);
});

test("inherited hours follow each employee and never combine shifts for one long appointment", () => {
  const staff = [createEmployee(), { ...createEmployee(), id: "employee-2",
    schedule: createSchedule({ monday: [{ start: "10:00", end: "12:00" }] }) }];
  const service = createService({ employeeIds: staff.map(({ id }) => id), inheritEmployeeHours: true });
  const monday = () => getAvailableSlotsForEmployees(service, staff, [], new Date(2026, 7, 3), 1, new Date(2026, 7, 1))
    .filter((slot) => slot.date === "2026-08-03");
  assert.deepEqual(monday().map((slot) => slot.startTime), ["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"]);
  assert.equal(resolveSlotStaff(staff, monday()[2], 1, null).selected.id, "employee-2");
  service.durationMinutes = 90;
  assert.deepEqual(monday().map((slot) => slot.startTime), ["10:00"]);
  staff[1].schedule.monday[0].start = "09:00";
  service.durationMinutes = 30;
  assert.equal(resolveSlotStaff(staff, monday()[0], 1, null).selected, null);
  assert.equal(resolveSlotStaff(staff, monday()[0], 1, "employee-2").selected.id, "employee-2");
  delete service.inheritEmployeeHours;
  assert.deepEqual(monday().map((slot) => slot.startTime), ["09:00", "09:30"]);
});
