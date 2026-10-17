-- Problem 2 only. Apply once after the installed suspension maintenance.
-- Existing tables, accounts, permissions and registration decisions are retained.
begin;
do $$ begin
 if to_regprocedure('public.irl_account_access()') is null or to_regprocedure('public.irl_bootstrap_before_suspension(text)') is null or to_regprocedure('public.irl_action_internal(jsonb)') is null then
  raise exception 'Install the completed Problem 1 update first. Do not reapply old migrations.';
 end if;
 if to_regclass('public.circle_member_restrictions') is not null or to_regprocedure('public.irl_admin_member(uuid)') is not null then
  raise exception 'Administrative management maintenance is already present. Do not apply it again.';
 end if;
 if not exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='storage' and c.relname='objects' and c.relrowsecurity) then
  raise exception 'Existing Storage RLS is required.';
 end if;
 if (select count(*) from pg_catalog.pg_policies where schemaname='public' and policyname='irl_active_account_required' and permissive='RESTRICTIVE' and cmd='ALL' and 'authenticated'=any(roles))<>25
  or not exists(select 1 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname='irl_active_account_storage_required' and permissive='RESTRICTIVE' and cmd='ALL' and 'authenticated'=any(roles)) then
  raise exception 'The existing suspension policies must be intact before this update.';
 end if;
end $$;

-- The Owner's existing permission editor discovers these grants automatically.
-- No existing administrator receives either grant automatically.
insert into public.permission_catalog(id,label) values
 ('view_connections','Inspect private member connections'),
 ('manage_connections','Remove connections for safety (also grant Inspect connections)');

-- Eligibility is separate from both circle_members and profiles.status.
-- Lifting a restriction does not add membership or restore a suspended account.
create table public.circle_member_restrictions(
 circle_id uuid not null references public.circles(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 reason text not null check(length(trim(reason)) between 10 and 2000),
 restricted_by uuid not null references public.profiles(id) on delete restrict,
 restricted_at timestamptz not null default now(),
 lifted_by uuid references public.profiles(id) on delete restrict,
 lifted_at timestamptz,
 primary key(circle_id,user_id),check((lifted_by is null)=(lifted_at is null))
);
alter table public.circle_member_restrictions enable row level security;
create index circle_restrictions_by_member on public.circle_member_restrictions(user_id);
revoke all on public.circle_member_restrictions from public,anon,authenticated;
grant select(circle_id,user_id,reason,restricted_by,restricted_at,lifted_by,lifted_at) on public.circle_member_restrictions to authenticated;
create policy circle_restrictions_managers_read on public.circle_member_restrictions for select to authenticated using(public.irl_permission('manage_circles'));
create policy irl_active_account_required on public.circle_member_restrictions as restrictive for all to authenticated using(public.irl_account_active()) with check(public.irl_account_active());

-- One row per pair/Moment, backed by the original directed consent records.
-- Ties identify the first stored row deterministically; both choices remain visible.
-- No acceptance date is invented: that field is absent from the existing schema.
create function public.irl_admin_connection_rows(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(x.payload order by x.created_at desc),'[]'::jsonb) from (
  select c.created_at,jsonb_build_object('id',c.id,'momentId',c.moment_id,'momentTitle',m.title,
   'status',case when c.status='connected' and other.status='connected' then 'connected' else 'pending' end,
   'requester',jsonb_build_object('id',a.id,'name',a.display_name,'avatarPath',a.avatar_path,'status',a.status),
   'recipient',jsonb_build_object('id',b.id,'name',b.display_name,'avatarPath',b.avatar_path,'status',b.status),
   'requestedAt',c.created_at,'reciprocalRequestedAt',other.created_at,
   'choices',jsonb_build_array(jsonb_build_object('id',c.id,'requesterId',c.requester_id,'status',c.status,'createdAt',c.created_at))
    ||case when other.id is not null then jsonb_build_array(jsonb_build_object('id',other.id,'requesterId',other.requester_id,'status',other.status,'createdAt',other.created_at)) else '[]'::jsonb end,
   'reports',case when public.irl_permission('manage_reports') then coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'reportedUserId',r.reported_user_id,'reporterId',r.reporter_id,'reason',r.reason,'status',r.status,'resolution',r.resolution,'createdAt',r.created_at)) from public.reports r where (r.reported_user_id in (c.requester_id,c.recipient_id) and r.reporter_id in (c.requester_id,c.recipient_id)) or (r.moment_id=c.moment_id and r.reporter_id in (c.requester_id,c.recipient_id))),'[]'::jsonb) else null end,
   'history',case when public.irl_permission('view_audit_log') then coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'action',l.action,'metadata',l.metadata,'createdAt',l.created_at) order by l.created_at desc) from public.admin_activity_log l where l.entity='connection' and l.metadata->>'momentId'=c.moment_id::text and ((l.metadata->>'requesterId'=c.requester_id::text and l.metadata->>'recipientId'=c.recipient_id::text) or (l.metadata->>'requesterId'=c.recipient_id::text and l.metadata->>'recipientId'=c.requester_id::text))),'[]'::jsonb) else null end) as payload
  from public.connections c join public.profiles a on a.id=c.requester_id join public.profiles b on b.id=c.recipient_id join public.moments m on m.id=c.moment_id
  left join public.connections other on other.moment_id=c.moment_id and other.requester_id=c.recipient_id and other.recipient_id=c.requester_id
  where (p_user is null or c.requester_id=p_user or c.recipient_id=p_user)
   and (other.id is null or (c.created_at,c.id)<(other.created_at,other.id))
 ) x;
$$;
revoke all on function public.irl_admin_connection_rows(uuid) from public,anon,authenticated;

create function public.irl_admin_connections() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform public.irl_require_permission('view_connections');
 return public.irl_admin_connection_rows(null);
end $$;
revoke all on function public.irl_admin_connections() from public,anon,authenticated;
grant execute on function public.irl_admin_connections() to authenticated;

create function public.irl_admin_member(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.profiles; answer_access boolean; result jsonb;
begin
 perform public.irl_require_permission('manage_users');
 select * into p from public.profiles where id=p_user;
 if not found then raise exception 'Member not found.'; end if;
 answer_access:=public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations');
 result:=jsonb_build_object(
  'profile',(select jsonb_build_object('id',p.id,'name',p.display_name,'avatarPath',p.avatar_path,'email',a.email,'emailVerifiedAt',a.email_confirmed_at,'createdAt',p.created_at,'updatedAt',p.updated_at,'status',p.status,'suspensionReason',p.suspension_reason,'role',r.role,'roleActive',r.active,'isOwner',exists(select 1 from public.platform_owner o where o.user_id=p.id),'birthDate',p.birth_date,'bio',p.bio,'area',p.approximate_area,'cityId',p.city_id,'cityName',(select name from public.cities where id=p.city_id),'interests',p.interests,'allowConnections',p.allow_connections) from auth.users a join public.user_roles r on r.user_id=a.id where a.id=p.id),
  'registrations',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'momentId',r.moment_id,'title',r.moment_snapshot->>'title','slug',r.moment_snapshot->>'slug','startsAt',r.moment_snapshot->>'startsAt','status',r.status,'registeredAt',r.registered_at,'approvedAt',r.approved_at,'attendedAt',r.attended_at,'updatedAt',r.updated_at,'cancellationReason',case when answer_access then r.cancellation_reason else null end,
   'answers',case when answer_access then coalesce((select jsonb_agg(jsonb_build_object('label',x.question_label,'kind',x.question_kind,'value',x.answer)) from public.registration_answers x where x.registration_id=r.id),'[]'::jsonb) else null end) order by r.registered_at desc) from public.registrations r where r.user_id=p.id),'[]'::jsonb),
  'circles',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'status',c.status,'joinedAt',cm.joined_at,'restriction',case when public.irl_permission('manage_circles') and cr.user_id is not null then jsonb_build_object('reason',cr.reason,'restrictedAt',cr.restricted_at,'liftedAt',cr.lifted_at) else null end) order by c.name)
   from public.circles c left join public.circle_members cm on cm.circle_id=c.id and cm.user_id=p.id left join public.circle_member_restrictions cr on cr.circle_id=c.id and cr.user_id=p.id
   where cm.user_id is not null or (public.irl_permission('manage_circles') and cr.user_id is not null)),'[]'::jsonb),
  'connections',case when public.irl_permission('view_connections') then public.irl_admin_connection_rows(p.id) else null end,
  'reports',case when public.irl_permission('manage_reports') then coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'reporterId',r.reporter_id,'reportedUserId',r.reported_user_id,'momentId',r.moment_id,'reason',r.reason,'status',r.status,'resolution',r.resolution,'createdAt',r.created_at,'resolvedAt',r.resolved_at) order by r.created_at desc) from public.reports r where r.reporter_id=p.id or r.reported_user_id=p.id),'[]'::jsonb) else null end,
  'history',case when public.irl_permission('view_audit_log') then coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'actorId',l.actor_id,'action',l.action,'entity',l.entity,'metadata',l.metadata,'createdAt',l.created_at) order by l.created_at desc,l.id desc) from public.admin_activity_log l
   where (l.entity in ('profile','circle_member') and l.entity_id=p.id::text) or (l.entity='connection' and (l.metadata->>'requesterId'=p.id::text or l.metadata->>'recipientId'=p.id::text)) or (l.entity='report' and exists(select 1 from public.reports r where r.id::text=l.entity_id and (r.reporter_id=p.id or r.reported_user_id=p.id)))),'[]'::jsonb) else null end,
  'canReadAnswers',answer_access);
 return result;
end $$;
revoke all on function public.irl_admin_member(uuid) from public,anon,authenticated;
grant execute on function public.irl_admin_member(uuid) to authenticated;

create function public.irl_admin_circle(p_circle uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.circles;
begin
 perform public.irl_require_permission('manage_circles');
 select * into c from public.circles where id=p_circle;
 if not found then raise exception 'Circle not found.'; end if;
 return jsonb_build_object(
  'circle',jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'organizer',c.organizer,'status',c.status,'createdAt',c.created_at,'updatedAt',c.updated_at,'categoryName',(select name from public.categories where id=c.category_id),'cityName',(select name from public.cities where id=c.city_id),
   'creator',(select jsonb_build_object('id',p.id,'name',p.display_name) from public.admin_activity_log l join public.profiles p on p.id=l.actor_id where l.entity='circle' and l.entity_id=c.id::text and l.action='circle_saved' and l.created_at=c.created_at order by l.id limit 1),
   'memberCount',(select count(*) from public.circle_members cm where cm.circle_id=c.id)),
  'members',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'avatarPath',p.avatar_path,'accountStatus',p.status,'isOwner',exists(select 1 from public.platform_owner o where o.user_id=p.id),'joinedAt',cm.joined_at) order by cm.joined_at,p.id) from public.circle_members cm join public.profiles p on p.id=cm.user_id where cm.circle_id=c.id),'[]'::jsonb),
  'restrictions',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'avatarPath',p.avatar_path,'accountStatus',p.status,'reason',cr.reason,'restrictedAt',cr.restricted_at,'liftedAt',cr.lifted_at) order by cr.restricted_at desc) from public.circle_member_restrictions cr join public.profiles p on p.id=cr.user_id where cr.circle_id=c.id),'[]'::jsonb),
  'moments',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'slug',m.slug,'status',m.status,'startsAt',m.starts_at) order by m.starts_at desc) from public.moments m where m.circle_id=c.id),'[]'::jsonb));
end $$;
revoke all on function public.irl_admin_circle(uuid) from public,anon,authenticated;
grant execute on function public.irl_admin_circle(uuid) to authenticated;

-- Only displayed Circle members/restrictions or connection participants receive
-- avatar access. No profile/DOB/email/answer table policy is broadened.
create function public.irl_management_avatar_allowed(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.avatar_path=p_path and (
  (public.irl_permission('manage_circles') and (exists(select 1 from public.circle_members cm where cm.user_id=p.id) or exists(select 1 from public.circle_member_restrictions cr where cr.user_id=p.id)))
  or (public.irl_permission('view_connections') and exists(select 1 from public.connections c where c.requester_id=p.id or c.recipient_id=p.id))));
$$;
revoke all on function public.irl_management_avatar_allowed(text) from public,anon,authenticated;
grant execute on function public.irl_management_avatar_allowed(text) to authenticated;
create policy admin_management_avatar_read on storage.objects for select to authenticated using(bucket_id='avatars' and public.irl_management_avatar_allowed(name));

create function public.irl_management_action(p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=public.irl_require_member(); t text:=p_action->>'type'; cid uuid; target uuid; reason text:=trim(coalesce(p_action->>'reason','')); joined timestamptz; c public.connections; removed jsonb;
begin
 if octet_length(p_action::text)>65536 then raise exception 'Keep this change below 64 KB.'; end if;
 if t in ('circle-member-remove','circle-member-restrict','circle-member-restore') then
  perform public.irl_require_permission('manage_circles');
  if length(reason) not between 10 and 2000 then raise exception 'Record a reason of ten to two thousand characters.'; end if;
  cid:=(p_action->>'circleId')::uuid;target:=(p_action->>'memberId')::uuid;
  if not exists(select 1 from public.circles where id=cid) then raise exception 'Circle not found.'; end if;
  if not exists(select 1 from public.profiles where id=target) then raise exception 'Member not found.'; end if;
  if exists(select 1 from public.platform_owner where user_id=target) then raise exception 'The platform Owner cannot be removed or restricted.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('irl:circle:'||cid::text||':'||target::text,0));
  select cm.joined_at into joined from public.circle_members cm where cm.circle_id=cid and cm.user_id=target;
  if t='circle-member-restore' then
   update public.circle_member_restrictions set lifted_at=now(),lifted_by=u where circle_id=cid and user_id=target and lifted_at is null;
   if not found then raise exception 'This Circle restriction has already been lifted or does not exist.'; end if;
   perform public.irl_log('circle_member_restriction_lifted','circle_member',target::text,jsonb_build_object('circleId',cid,'memberId',target,'reason',reason));
  else
   if t='circle-member-restrict' then
    if exists(select 1 from public.circle_member_restrictions where circle_id=cid and user_id=target and lifted_at is null) then raise exception 'This member is already restricted from this Circle.'; end if;
    insert into public.circle_member_restrictions(circle_id,user_id,reason,restricted_by) values(cid,target,reason,u)
     on conflict(circle_id,user_id) do update set reason=excluded.reason,restricted_by=excluded.restricted_by,restricted_at=now(),lifted_by=null,lifted_at=null;
   elsif joined is null then raise exception 'This member is no longer in this Circle.';
   end if;
   delete from public.circle_members where circle_id=cid and user_id=target;
   perform public.irl_log(case when t='circle-member-restrict' then 'circle_member_restricted' else 'circle_member_removed' end,'circle_member',target::text,jsonb_build_object('circleId',cid,'memberId',target,'reason',reason,'joinedAt',joined));
  end if;
  perform public.irl_notify(target,'circle_membership_updated','Your Circle membership has an update.',(select name from public.circles where id=cid),'/circles/'||cid::text);
  return jsonb_build_object('ok',true,'entityId',cid);
 elsif t='connection-remove' then
  perform public.irl_require_permission('view_connections');perform public.irl_require_permission('manage_connections');
  if length(reason) not between 10 and 2000 then raise exception 'Record a reason of ten to two thousand characters.'; end if;
  select * into c from public.connections where id=(p_action->>'connectionId')::uuid;
  if not found then raise exception 'Connection not found or already removed.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('irl:connection:'||c.moment_id::text||':'||least(c.requester_id,c.recipient_id)::text||':'||greatest(c.requester_id,c.recipient_id)::text,0));
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'requesterId',x.requester_id,'recipientId',x.recipient_id,'status',x.status,'createdAt',x.created_at)),'[]'::jsonb) into removed from public.connections x where x.moment_id=c.moment_id and ((x.requester_id=c.requester_id and x.recipient_id=c.recipient_id) or (x.requester_id=c.recipient_id and x.recipient_id=c.requester_id));
  delete from public.connections where moment_id=c.moment_id and ((requester_id=c.requester_id and recipient_id=c.recipient_id) or (requester_id=c.recipient_id and recipient_id=c.requester_id));
  if not found then raise exception 'Connection not found or already removed.'; end if;
  perform public.irl_log('connection_removed_for_safety','connection',c.id::text,jsonb_build_object('momentId',c.moment_id,'requesterId',c.requester_id,'recipientId',c.recipient_id,'reason',reason,'removedChoices',removed));
  return jsonb_build_object('ok',true,'entityId',c.id);
 end if;
 raise exception 'Choose a supported management action.';
end $$;
revoke all on function public.irl_management_action(jsonb) from public,anon,authenticated;

-- Preserve the existing dispatcher/projections; serialize Circle eligibility
-- checks with removals/restrictions so an existing session cannot race a rejoin.
alter function public.irl_action(jsonb) rename to irl_action_before_management;
revoke all on function public.irl_action_before_management(jsonb) from public,anon,authenticated;
create function public.irl_action(p_action jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid; cid uuid; target uuid;
begin
 if p_action->>'type' in ('circle-member-remove','circle-member-restrict','circle-member-restore','connection-remove') then return public.irl_management_action(p_action); end if;
 if p_action->>'type'='circle' then
  u:=public.irl_require_member();cid:=(p_action->>'circleId')::uuid;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('irl:circle:'||cid::text||':'||u::text,0));
  if coalesce((p_action->>'joined')::boolean,false) and exists(select 1 from public.circle_member_restrictions where circle_id=cid and user_id=u and lifted_at is null) then raise exception 'Your membership eligibility is restricted for this Circle. Contact the hosting team.'; end if;
 elsif p_action->>'type'='connection' then
  u:=public.irl_require_member();cid:=(p_action->>'momentId')::uuid;target:=(p_action->>'userId')::uuid;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('irl:connection:'||cid::text||':'||least(u,target)::text||':'||greatest(u,target)::text,0));
 end if;
 return public.irl_action_before_management(p_action);
end $$;
revoke all on function public.irl_action(jsonb) from public,anon,authenticated;
grant execute on function public.irl_action(jsonb) to authenticated;

-- Existing member-directory permission already authorizes these account facts.
-- The suspension wrapper remains in the chain and retains its narrow response.
alter function public.irl_bootstrap(text) rename to irl_bootstrap_before_management;
revoke all on function public.irl_bootstrap_before_management(text) from public,anon,authenticated;
create function public.irl_bootstrap(p_city_id text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; members jsonb;
begin
 result:=public.irl_bootstrap_before_management(p_city_id);
 select coalesce(jsonb_agg(x.payload||jsonb_build_object('role',r.role,'role_active',r.active,'email_confirmed_at',a.email_confirmed_at,'is_owner',exists(select 1 from public.platform_owner o where o.user_id=r.user_id)) order by x.ordinality),'[]'::jsonb) into members
  from jsonb_array_elements(coalesce(result->'members','[]'::jsonb)) with ordinality x(payload,ordinality)
  join public.user_roles r on r.user_id::text=x.payload->>'id' join auth.users a on a.id=r.user_id;
 return jsonb_set(result,'{members}',members);
end $$;
revoke all on function public.irl_bootstrap(text) from public,anon,authenticated;
grant execute on function public.irl_bootstrap(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
