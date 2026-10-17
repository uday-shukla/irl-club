-- Problem 1 only. Apply once, AFTER existing migrations 001 through 007.
-- No tables, accounts, registrations or moderation history are reset or removed.
-- Authenticated suspended accounts lose ordinary reads as well as existing writes.
begin;

do $$
declare t text;
begin
 if to_regprocedure('public.irl_bootstrap(text)') is null
    or to_regprocedure('public.irl_action_internal(jsonb)') is null
    or to_regprocedure('public.irl_receipt_projection(jsonb)') is null then
  raise exception 'Required existing migrations 001 through 007 were not found. Stop and inspect; do not reapply old migrations.';
 end if;
 if to_regprocedure('public.irl_bootstrap_before_suspension(text)') is not null
    or to_regprocedure('public.irl_account_access()') is not null then
  raise exception 'Suspension maintenance is already present. Stop instead of applying this migration again.';
 end if;
 foreach t in array array['cities','categories','profiles','platform_owner','user_roles','permission_catalog','admin_permissions','platform_settings','media','circles','moments','moment_locations','moment_images','moment_questions','registrations','registration_answers','saved_moments','circle_members','connections','user_blocks','reports','notifications','payments','feedback','admin_activity_log'] loop
  if not exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=t and c.relrowsecurity) then
   raise exception 'Expected existing RLS table % was not found. Stop and inspect the current database.',t;
  end if;
 end loop;
 if not exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and c.relrowsecurity) then
  raise exception 'Expected existing Storage RLS was not found. Stop and inspect the current database.';
 end if;
end $$;

create function public.irl_account_active() returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active');
$$;
revoke all on function public.irl_account_active() from public,anon,authenticated;
grant execute on function public.irl_account_active() to authenticated;

-- The only suspended-account read surface: status, reason, support address,
-- and this account's own appeal/support records. No target-user argument.
create function public.irl_account_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.profiles; since_at timestamptz; episode text; requests jsonb;
begin
 if u is null then raise exception 'Sign in to check your account access.'; end if;
 select * into p from public.profiles where id=u;
 if not found then
  return jsonb_build_object('status','unavailable','reason','','since',null,'supportEmail','','requests','[]'::jsonb);
 end if;
 if p.status='suspended' then
  select l.created_at,l.id::text into since_at,episode from public.admin_activity_log l
   where l.action='user_suspended' and l.entity='profile' and l.entity_id=u::text order by l.created_at desc,l.id desc limit 1;
  since_at:=coalesce(since_at,p.updated_at);
  episode:=coalesce(episode,'profile:'||p.updated_at::text);
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'status',x.status,'message',x.reason,'resolution',x.resolution,'createdAt',x.created_at,'resolvedAt',x.resolved_at) order by x.created_at desc),'[]'::jsonb)
   into requests from (
    select r.id,r.status,r.reason,r.resolution,r.created_at,r.resolved_at,
     case l.action when 'suspension_appeal_submitted' then 'appeal' else 'support' end as kind
    from public.reports r join public.admin_activity_log l on l.entity='report' and l.entity_id=r.id::text and l.actor_id=r.reporter_id
    where r.reporter_id=u and l.action in ('suspension_appeal_submitted','suspension_support_requested')
      and l.metadata->>'suspension_id'=episode order by r.created_at desc limit 20
   ) x;
 end if;
 return jsonb_build_object('status',p.status,'reason',case when p.status='suspended' then p.suspension_reason else '' end,
  'since',since_at,'supportEmail',coalesce((select s.support_email from public.platform_settings s where singleton),''),
  'requests',coalesce(requests,'[]'::jsonb));
end $$;
revoke all on function public.irl_account_access() from public,anon,authenticated;
grant execute on function public.irl_account_access() to authenticated;

-- Narrow, audited exception to suspension. It never invokes the ordinary action
-- dispatcher, accepts no user/status/role fields, and cannot restore an account.
create function public.irl_suspension_request(p_kind text,p_message text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.profiles; episode text; audit_action text; existing uuid; eid uuid; recent timestamptz;
begin
 if u is null then raise exception 'Sign in before sending a suspension request.'; end if;
 if p_kind is null or p_kind not in ('appeal','support') then raise exception 'Choose appeal or support.'; end if;
 if p_message is null or length(trim(p_message)) not between 10 and 2000 then raise exception 'Use between 10 and 2000 characters for your request.'; end if;
 select * into p from public.profiles where id=u for update;
 if not found or p.status<>'suspended' then raise exception 'Suspension requests are available only while your account is suspended.'; end if;
 audit_action:=case when p_kind='appeal' then 'suspension_appeal_submitted' else 'suspension_support_requested' end;
 select l.id::text into episode from public.admin_activity_log l where l.action='user_suspended' and l.entity='profile' and l.entity_id=u::text order by l.created_at desc,l.id desc limit 1;
 episode:=coalesce(episode,'profile:'||p.updated_at::text);
 select r.id into existing from public.reports r join public.admin_activity_log l on l.entity='report' and l.entity_id=r.id::text and l.actor_id=r.reporter_id
  where r.reporter_id=u and r.status='open' and l.action=audit_action and l.metadata->>'suspension_id'=episode
  order by r.created_at desc limit 1;
 if existing is not null then return jsonb_build_object('ok',true,'requestId',existing,'alreadyOpen',true); end if;
 select max(r.created_at) into recent from public.reports r join public.admin_activity_log l on l.entity='report' and l.entity_id=r.id::text and l.actor_id=r.reporter_id
  where r.reporter_id=u and l.action=audit_action and l.metadata->>'suspension_id'=episode;
 if recent>now()-interval '24 hours' then raise exception 'A recent request of this type was reviewed. Wait 24 hours before sending another.'; end if;
 insert into public.reports(reporter_id,reported_user_id,reason) values(u,u,trim(p_message)) returning id into eid;
 perform public.irl_log(audit_action,'report',eid::text,jsonb_build_object('suspension_id',episode,'kind',p_kind));
 return jsonb_build_object('ok',true,'requestId',eid,'alreadyOpen',false);
end $$;
revoke all on function public.irl_suspension_request(text,text) from public,anon,authenticated;
grant execute on function public.irl_suspension_request(text,text) to authenticated;

-- Preserve the actual existing loader unchanged behind an uncallable internal
-- name. Security-definer loaders bypass RLS, so they need their own status gate.
alter function public.irl_bootstrap(text) rename to irl_bootstrap_before_suspension;
revoke all on function public.irl_bootstrap_before_suspension(text) from public,anon,authenticated;
create function public.irl_bootstrap(p_city_id text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); access jsonb; result jsonb; report_rows jsonb;
begin
 if u is not null and not public.irl_account_active() then
  access:=public.irl_account_access();
  return jsonb_build_object('memberId',u,'isAdmin',false,'isOwner',false,'selectedCity',null,
   'profile',jsonb_build_object('id',u,'status',access->>'status'),'accountAccess',access,
   'settings',jsonb_build_object('support_email',access->>'supportEmail'),
   'moments','[]'::jsonb,'registrations','[]'::jsonb,'cities','[]'::jsonb,'categories','[]'::jsonb,
   'permissions','[]'::jsonb,'permissionCatalog','[]'::jsonb,'saved','[]'::jsonb,'circleMemberships','[]'::jsonb,
   'circles','[]'::jsonb,'notifications','[]'::jsonb,'members','[]'::jsonb,'reports','[]'::jsonb,
   'activity','[]'::jsonb,'media','[]'::jsonb,'admins','[]'::jsonb,'connections','[]'::jsonb,
   'blocks','[]'::jsonb,'payments','[]'::jsonb,'metrics',jsonb_build_object('users',null,'revenueMinor',null));
 end if;
 result:=public.irl_bootstrap_before_suspension(p_city_id);
 -- Classify only reports already authorized by the existing loader, using
 -- immutable audit provenance rather than trusting a member-written prefix.
 select coalesce(jsonb_agg(r.payload||jsonb_build_object('suspension_request_kind',
  (select case l.action when 'suspension_appeal_submitted' then 'appeal' else 'support' end
   from public.admin_activity_log l where l.entity='report' and l.entity_id=r.payload->>'id'
    and l.actor_id::text=r.payload->>'reporter_id' and l.action in ('suspension_appeal_submitted','suspension_support_requested')
   order by l.id desc limit 1)) order by r.ordinality),'[]'::jsonb) into report_rows
  from jsonb_array_elements(coalesce(result->'reports','[]'::jsonb)) with ordinality as r(payload,ordinality);
 return jsonb_set(result,'{reports}',report_rows);
end $$;
revoke all on function public.irl_bootstrap(text) from public,anon,authenticated;
grant execute on function public.irl_bootstrap(text) to anon,authenticated;

-- Restrictive policies combine with, rather than replace, all existing read
-- and permission policies. Anonymous public discovery remains unchanged.
do $$ declare t text; begin
 foreach t in array array['cities','categories','profiles','platform_owner','user_roles','permission_catalog','admin_permissions','platform_settings','media','circles','moments','moment_locations','moment_images','moment_questions','registrations','registration_answers','saved_moments','circle_members','connections','user_blocks','reports','notifications','payments','feedback','admin_activity_log'] loop
  execute format('create policy irl_active_account_required on public.%I as restrictive for all to authenticated using (public.irl_account_active()) with check (public.irl_account_active())',t);
 end loop;
end $$;
create policy irl_active_account_storage_required on storage.objects as restrictive for all to authenticated
 using(bucket_id not in ('moment-media','avatars') or public.irl_account_active())
 with check(bucket_id not in ('moment-media','avatars') or public.irl_account_active());
notify pgrst, 'reload schema';
commit;
