# Activation release checklist

Use an isolated Supabase test project and synthetic customers. Keep email and payment integrations in test mode. Check each box after manual verification. These checks are pending.

## 1. Database and existing businesses

- [ ] Review public-booking-activation.sql against the installed appointment triggers, including any separate Free quota trigger. Apply it in staging before running the updated code.
- [ ] Open a service created before the migration. Confirm inheritance is unchecked, existing ranges are intact and existing bookings appear at their original times.
- [ ] Rerun the migration and confirm the same service still has its original schedule.

## 2. Free signup and staff hours

- [ ] Complete registration and create a professional working 13:00–14:00. Create a 30-minute service. Confirm inherited hours are selected and the service schedule step is skipped.
- [ ] Save an unassigned service. Verify it appears internally and is absent from the public catalog. Assign visible staff and reload the public catalog.
- [ ] On Pro, assign a second professional working 14:00–16:00. Check the six half-hour slots and the corresponding professional for each.
- [ ] Change the duration to 90 minutes. Only the second professional can provide a full session.
- [ ] Edit employee hours and verify inherited availability changes. Disable inheritance, set narrower hours and check that the service respects both schedules.
- [ ] Test a blocked day, an occupied slot and a special opening.

## 3. First share

- [ ] Hide assigned staff or the service and verify setup points to the missing configuration. Test a service with no compatible slots and a service with missing payment settings.
- [ ] With a valid service, open and close the catalog. Copy the link and download the PNG. Scan the QR and compare the destination with the public link. The guide should still be pending.
- [ ] Choose WhatsApp. Verify that Messages shows the welcome template, business name and catalog link. Reload and confirm setup is complete. Sending the message is manual.
- [ ] Revisit Home with an older business that completed setup and has only manual bookings. Check the first-booking prompt. After a public booking, reload Home and check it disappears.

## 4. Public reservation

- [ ] Use two businesses with different staff. Verify isolated availability, including staff with the same display name.
- [ ] Select a slot with one eligible professional, then go back and select a slot with two. Check automatic selection, manual selection and the confirmation summary.
- [ ] Compare identical local and business times, then different times and a date rollover. Verify the stored instant, establishment calendar and confirmation email.
- [ ] Check empty months, offline loading, an unavailable service and a conflict from a second session. Confirm name, phone and email are required.

## 5. Quotas

- [ ] With 15 public Free reservations in December, book in January. Verify a December booking is blocked and January consumes its own quota.
- [ ] Check 150 public Pro reservations and unlimited Infinity reservations. Use different test customers to isolate monthly limits.
- [ ] Add dashboard appointments and walk-ins before and after the monthly cap. Check counters and verify manual appointments still occupy their time slots.
- [ ] Cancel and reschedule across months. A failed move to a full month must keep the original appointment. Submit two different slots concurrently for the last monthly quota and verify only one succeeds.
- [ ] For a single customer and business, verify both fourth-booking rejections independently. Use the same appointment date across different submission days, then different appointment dates on one submission day. Verify another customer can still reserve.
