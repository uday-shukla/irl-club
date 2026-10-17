-- Problem 3 only. Apply once after the completed suspension and management updates.
-- Keep one registration per member/Moment; preserve declined applications privately.
begin;
do $$ begin
 if to_regprocedure('public.irl_bootstrap_before_management(text)') is null or to_regprocedure('public.irl_action_before_management(jsonb)') is null or to_regprocedure('public.irl_admin_member(uuid)') is null then
  raise exception 'Install the completed Problem 2 update first. Do not reapply old migrations.';
 end if;
 if to_regclass('public.registration_reapplication_history') is not null or to_regprocedure('public.irl_action_before_reapplication(jsonb)') is not null then
  raise exception 'Reapplication maintenance is already present. Do not apply it again.';
 end if;
 if (select count(*) from pg_catalog.pg_policies p join pg_catalog.pg_class c on c.relname=p.tablename join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relrowsecurity and p.schemaname='public' and p.policyname='irl_active_account_required' and p.permissive='RESTRICTIVE' and p.cmd='ALL' and 'authenticated'=any(p.roles))<>26
  or not exists(select 1 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='irl_active_account_storage_required' and permissive='RESTRICTIVE' and cmd='ALL' and 'authenticated'=any(roles)) then
  raise exception 'The completed suspension policies must be intact before this update.';
 end if;
 if not exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and c.relrowsecurity) then raise exception 'Existing Storage RLS is required.'; end if;
 if not exists(select 1 from pg_catalog.pg_constraint where conrelid='public.registrations'::regclass and contype='u' and pg_catalog.pg_get_constraintdef(oid)='UNIQUE (moment_id, user_id)') then raise exception 'The existing one-registration-per-member constraint is required.'; end if;
end $$;

-- One immutable declined snapshot per allowance. Only consumption is updated.
-- Previous answers stay separate from the general audit log and directory reads.
create table public.registration_reapplication_history(
 id uuid primary key default gen_random_uuid(),
 registration_id uuid not null references public.registrations(id) on delete restrict,
 applied_at timestamptz not null,
 declined_at timestamptz not null,
 declined_by uuid references public.profiles(id) on delete restrict,
 previous_approved_at timestamptz,
 previous_terms_accepted_at timestamptz,
 previous_receipt jsonb not null,
 previous_answers jsonb not null check(jsonb_typeof(previous_answers)='array'),
 allowed_at timestamptz not null default now(),
 allowed_by uuid not null references public.profiles(id) on delete restrict,
 consumed_at timestamptz,
 check(consumed_at is null or consumed_at>=allowed_at)
);
create unique index one_open_reapplication_allowance on public.registration_reapplication_history(registration_id) where consumed_at is null;
create index reapplication_history_registration on public.registration_reapplication_history(registration_id,allowed_at desc);
alter table public.registration_reapplication_history enable row level security;
revoke all on public.registration_reapplication_history from public,anon,authenticated;
grant select(id,registration_id,applied_at,declined_at,declined_by,previous_approved_at,previous_terms_accepted_at,previous_receipt,previous_answers,allowed_at,allowed_by,consumed_at) on public.registration_reapplication_history to authenticated;
create policy reapplication_reviewers_read on public.registration_reapplication_history for select to authenticated using(public.irl_permission('approve_registrations') or public.irl_permission('manage_registrations'));
create policy irl_active_account_required on public.registration_reapplication_history as restrictive for all to authenticated using(public.irl_account_active()) with check(public.irl_account_active());

create function public.irl_reapplication_allowed(p_moment uuid,p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select p_user=auth.uid() and exists(select 1 from public.registrations r join public.moments m on m.id=r.moment_id join public.registration_reapplication_history h on h.registration_id=r.id
  where r.moment_id=p_moment and r.user_id=p_user and r.status='declined' and m.registration_mode='request' and h.consumed_at is null);
$$;
revoke all on function public.irl_reapplication_allowed(uuid,uuid) from public,anon,authenticated;

-- Replace only the exact decline guard in the inspected private dispatcher.
-- All original validation, question handling, capacity locks and upserts remain.
-- An unexpected dispatcher aborts this entire migration instead of being overwritten.
do $$
declare definition text; old_guard text:=$guard$if exists(select 1 from public.registrations where user_id=u and moment_id=id and status='declined') then raise exception 'This request was declined. Contact the host before applying again.'; end if;$guard$;
 new_guard text:=$guard$if exists(select 1 from public.registrations where user_id=u and moment_id=id and status='declined') and not public.irl_reapplication_allowed(id,u) then raise exception 'This request was declined. Contact the host before applying again.'; end if;$guard$;
begin
 definition:=pg_catalog.pg_get_functiondef('public.irl_action_internal(jsonb)'::regprocedure);
 if (length(definition)-length(replace(definition,old_guard,'')))/length(old_guard)<>1 then
  raise exception 'The existing registration dispatcher differs from the inspected version. Stop and inspect; no existing functions were replaced.';
 end if;
 execute replace(definition,old_guard,new_guard);
end $$;
revoke all on function public.irl_action_internal(jsonb) from public,anon,authenticated;

create function public.irl_registration_history(p_registration uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform public.irl_require_member();
 if not(public.irl_permission('approve_registrations') or public.irl_permission('manage_registrations')) then raise exception 'Your administrator role does not include registration-history permission.'; end if;
 if not exists(select 1 from public.registrations where id=p_registration) then raise exception 'Registration not found.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'appliedAt',h.applied_at,'declinedAt',h.declined_at,'declinedBy',(select display_name from public.profiles where id=h.declined_by),
  'allowedAt',h.allowed_at,'allowedBy',(select display_name from public.profiles where id=h.allowed_by),'consumedAt',h.consumed_at,
  'answers',coalesce((select jsonb_agg(jsonb_build_object('label',a->>'label','kind',a->>'kind','value',a->'value')) from jsonb_array_elements(h.previous_answers) a),'[]'::jsonb)) order by h.allowed_at desc,h.id)
  from public.registration_reapplication_history h where h.registration_id=p_registration),'[]'::jsonb);
end $$;
revoke all on function public.irl_registration_history(uuid) from public,anon,authenticated;
grant execute on function public.irl_registration_history(uuid) to authenticated;

alter function public.irl_action(jsonb) rename to irl_action_before_reapplication;
revoke all on function public.irl_action_before_reapplication(jsonb) from public,anon,authenticated;
create function public.irl_action(p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid; mid uuid; m public.moments; r public.registrations; h public.registration_reapplication_history; result jsonb;
begin
 if p_action->>'type'='registration-allow-reapplication' then
  u:=public.irl_require_member();perform public.irl_require_permission('approve_registrations');
  if p_action is null or jsonb_typeof(p_action)<>'object' or octet_length(p_action::text)>65536 then raise exception 'Send a valid action below 64 KB.'; end if;
  select moment_id into mid from public.registrations where id=(p_action->>'registrationId')::uuid;
  select * into m from public.moments where id=mid for update;
  select * into r from public.registrations where id=(p_action->>'registrationId')::uuid for update;
  if not found then raise exception 'Registration not found.'; end if;
  if r.status<>'declined' or m.registration_mode<>'request' then raise exception 'Only declined Request-to-Join applications can be reopened.'; end if;
  if m.status not in ('published','full') or m.starts_at<=now() then raise exception 'Registration for this Moment is closed.'; end if;
  select * into h from public.registration_reapplication_history where registration_id=r.id and consumed_at is null for update;
  if found then return jsonb_build_object('ok',true,'entityId',r.id); end if;
  insert into public.registration_reapplication_history(registration_id,applied_at,declined_at,declined_by,previous_approved_at,previous_terms_accepted_at,previous_receipt,previous_answers,allowed_by)
   values(r.id,r.registered_at,r.updated_at,r.decided_by,r.approved_at,r.terms_accepted_at,public.irl_receipt_projection(r.moment_snapshot),
    coalesce((select jsonb_agg(jsonb_build_object('questionKey',a.question_key,'label',a.question_label,'kind',a.question_kind,'value',a.answer) order by a.question_key) from public.registration_answers a where a.registration_id=r.id),'[]'::jsonb),u) returning * into h;
  perform public.irl_log('registration_reapplication_allowed','registration',r.id::text,jsonb_build_object('momentId',mid,'historyId',h.id));
  perform public.irl_notify(r.user_id,'registration_reapplication_allowed','You may apply again.',m.title||': submit a new request for the host to review.','/moments/'||m.slug);
  return jsonb_build_object('ok',true,'entityId',r.id);
 elsif p_action->>'type'='join' then
  u:=public.irl_require_member();mid:=(p_action->>'momentId')::uuid;
  select * into m from public.moments where id=mid for update;
  select * into r from public.registrations where moment_id=mid and user_id=u for update;
  if r.status='declined' then
   select * into h from public.registration_reapplication_history where registration_id=r.id and consumed_at is null for update;
   if not found then raise exception 'This request was declined. Contact the host before applying again.'; end if;
   if m.registration_mode<>'request' then raise exception 'Reapplication requires a Request-to-Join Moment.'; end if;
  end if;
  result:=public.irl_action_before_reapplication(p_action);
  if r.status='declined' then
   if result->'registration'->>'status' is distinct from 'pending' then raise exception 'A new application must enter the pending review workflow.'; end if;
   update public.registration_reapplication_history set consumed_at=now() where id=h.id and consumed_at is null;
   update public.registrations set decided_by=null where id=r.id;
   result:=jsonb_set(result,'{registration,decided_by}','null'::jsonb);
   perform public.irl_log('registration_reapplied','registration',r.id::text,jsonb_build_object('momentId',mid,'historyId',h.id));
  end if;
  return result;
 end if;
 return public.irl_action_before_reapplication(p_action);
end $$;
revoke all on function public.irl_action(jsonb) from public,anon,authenticated;
grant execute on function public.irl_action(jsonb) to authenticated;

-- Enrich only the already-authorized registration projection. No history answers
-- are placed in bootstrap, public receipts, the user directory or audit metadata.
alter function public.irl_bootstrap(text) rename to irl_bootstrap_before_reapplication;
revoke all on function public.irl_bootstrap_before_reapplication(text) from public,anon,authenticated;
create function public.irl_bootstrap(p_city_id text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; registrations jsonb;
begin
 result:=public.irl_bootstrap_before_reapplication(p_city_id);
 select coalesce(jsonb_agg(x.payload||jsonb_build_object('reapplication_allowed',r.status='declined' and exists(select 1 from public.moments m where m.id=r.moment_id and m.registration_mode='request') and exists(select 1 from public.registration_reapplication_history h where h.registration_id=r.id and h.consumed_at is null),
  'reapplication_history_count',(select count(*) from public.registration_reapplication_history h where h.registration_id=r.id)) order by x.ordinality),'[]'::jsonb) into registrations
  from jsonb_array_elements(coalesce(result->'registrations','[]'::jsonb)) with ordinality x(payload,ordinality)
  join public.registrations r on r.id::text=x.payload->>'id';
 return jsonb_set(result,'{registrations}',registrations);
end $$;
revoke all on function public.irl_bootstrap(text) from public,anon,authenticated;
grant execute on function public.irl_bootstrap(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
