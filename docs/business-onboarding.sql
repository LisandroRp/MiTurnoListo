-- Apply before deploying the account onboarding endpoint.
begin;

alter table public.businesses
  add column if not exists onboarding_completed_at timestamptz;

-- Existing appointments are evidence the business has already used the agenda.
update public.businesses as business
set onboarding_completed_at = now()
where business.onboarding_completed_at is null
  and exists (
    select 1 from public.appointments as appointment
    where appointment.business_id = business.id
  );

commit;
