-- Review after subscription-plans-05-visible-resources.sql, before deploying the app.
begin;

alter table public.services
  add column if not exists inherit_employee_hours boolean not null default false;

-- Serialize quota decisions per business, including moves across calendar months.
create or replace function public.enforce_public_booking_quota()
returns trigger language plpgsql security definer set search_path = '' as $quota$
declare
  zone text;
  quota integer;
  month_start timestamptz;
  month_end timestamptz;
  used bigint;
begin
  if new.source::text is distinct from 'public'
    or new.appointment_status::text in ('cancelled', 'rescheduled')
    or new.status::text = 'cancelled' then return new; end if;

  select b.timezone, case b.subscription_tier::text when 'free' then 15 when 'pro' then 150 end
    into zone, quota from public.businesses b where b.id = new.business_id for update;
  if quota is null then return new; end if;
  month_start := date_trunc('month', new.starts_at at time zone zone) at time zone zone;
  month_end := (date_trunc('month', new.starts_at at time zone zone) + interval '1 month') at time zone zone;

  if tg_op = 'UPDATE' and old.business_id = new.business_id and old.source::text = 'public'
    and old.starts_at >= month_start and old.starts_at < month_end
    and old.appointment_status::text not in ('cancelled','rescheduled')
    and old.status::text <> 'cancelled' then return new; end if;

  if tg_op = 'INSERT' and new.rescheduled_from_appointment_id is not null then
    update public.appointments set appointment_status = 'rescheduled'
      where id = new.rescheduled_from_appointment_id and business_id = new.business_id
        and source = 'public' and appointment_status not in ('cancelled','rescheduled') and status <> 'cancelled';
    if not found then raise exception 'Invalid rescheduling source.'; end if;
  end if;

  select count(*) into used from public.appointments
    where business_id = new.business_id and source = 'public' and id <> new.id
    and appointment_status not in ('cancelled','rescheduled') and status <> 'cancelled'
    and starts_at >= month_start and starts_at < month_end;
  if used >= quota then
    raise exception 'PLAN_LIMIT:Este negocio completó las reservas online de ese mes. Elegí otro mes.';
  end if;
  return new;
end;
$quota$;
revoke all on function public.enforce_public_booking_quota() from public, anon, authenticated;
drop trigger if exists enforce_pro_plan_quota on public.appointments;
drop trigger if exists enforce_public_booking_quota on public.appointments;
create trigger enforce_public_booking_quota before insert or update on public.appointments
  for each row execute function public.enforce_public_booking_quota();

create or replace function public.full_public_booking_months(p_business_id uuid)
returns text[] language sql stable security invoker set search_path = '' as $months$
  select coalesce(array_agg(full_month), array[]::text[]) from (
    select to_char(a.starts_at at time zone b.timezone, 'YYYY-MM') as full_month
    from public.appointments a join public.businesses b on b.id = a.business_id
    where a.business_id = p_business_id and a.source = 'public'
      and a.appointment_status not in ('cancelled','rescheduled') and a.status <> 'cancelled'
      and a.starts_at >= date_trunc('month', now() at time zone b.timezone) at time zone b.timezone
    group by 1, b.subscription_tier
    having count(*) >= case b.subscription_tier::text when 'free' then 15 when 'pro' then 150 end
  ) months;
$months$;
revoke all on function public.full_public_booking_months(uuid) from public, anon, authenticated;
grant execute on function public.full_public_booking_months(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
