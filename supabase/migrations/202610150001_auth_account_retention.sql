begin;
set local lock_timeout='10s';
-- No user is deleted by this migration. Deletion is a later explicit dashboard action.
do $guard$
declare actual text; pattern text:=$tokens$('(?:[^']|'')*'|"(?:[^"]|"")*"|[[:alnum:]_$]+|[~!@#%^&*+=|<>:/?-]+|[^[:space:]])$tokens$;
begin
 if current_user<>'postgres' then raise exception 'Run as postgres in the existing SQL Editor.';end if;
 if to_regprocedure('public.irl_removed_content(text)') is null then raise exception 'Completed soft deletion is required.';end if;
 if exists(select 1 from information_schema.columns where table_schema='public' and table_name='profiles' and column_name in('auth_user_id','auth_deleted_at')) then raise exception 'Account retention already installed or unexpected columns exist; stop.';end if;
 if not exists(select 1 from pg_constraint where conrelid='public.profiles'::regclass and conname='profiles_id_fkey' and confrelid='auth.users'::regclass and confdeltype='c') then raise exception 'Profile Auth relationship differs; stop.';end if;
 if exists(select 1 from public.profiles p left join auth.users a on a.id=p.id where a.id is null) then raise exception 'Existing orphan profiles require inspection.';end if;
 if (select count(*) from public.platform_owner o join auth.users a on a.id=o.user_id join public.profiles p on p.id=o.user_id join public.user_roles r on r.user_id=o.user_id where a.email_confirmed_at is not null and p.status='active' and r.role='owner' and r.active)<>1 then raise exception 'Expected protected Owner missing.';end if;
 if (select count(*) from pg_trigger where not tgisinternal and tgenabled='O' and tgname in('protect_platform_owner','protect_owner_role'))<>2 then raise exception 'Owner protection triggers differ.';end if;
select prosrc into actual from pg_proc where oid='public.irl_new_user()'::regprocedure;
 if (select jsonb_agg(z[1] order by ord) from regexp_matches(actual, pattern,'g') with ordinality r(z,ord)) is distinct from
    (select jsonb_agg(z[1] order by ord) from regexp_matches($expected$
begin
 insert into public.profiles(id,display_name,city_id) values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',''),60),(select city_id from public.platform_settings where singleton));
 insert into public.user_roles(user_id) values(new.id);
 return new;
end $expected$, pattern,'g') with ordinality r(z,ord)) then
 raise exception 'Existing irl_new_user() differs; stop and inspect. No changes applied.';end if;
select prosrc into actual from pg_proc where oid='public.irl_bootstrap_before_suspension(text)'::regprocedure;
 if (select jsonb_agg(z[1] order by ord) from regexp_matches(actual, pattern,'g') with ordinality r(z,ord)) is distinct from
    (select jsonb_agg(z[1] order by ord) from regexp_matches($expected$
declare u uuid:=auth.uid(); result jsonb; staff boolean; reg_staff boolean; city text;
begin
 staff:=exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id where r.user_id=u and r.role in ('owner','admin') and r.active and p.status='active');
 reg_staff:=public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations');
 city:=coalesce((select id from public.cities where id=p_city_id and active),(select c.id from public.profiles p join public.cities c on c.id=p.city_id and c.active where p.id=u),(select city_id from public.platform_settings where singleton));
 result:=jsonb_build_object(
  'memberId',u,'isAdmin',staff,'isOwner',public.irl_is_owner(),'selectedCity',city,
  'permissions',coalesce((select jsonb_agg(id) from public.permission_catalog where public.irl_permission(id)),'[]'),
  'permissionCatalog',case when public.irl_is_owner() or public.irl_permission('manage_admins') then (select jsonb_agg(jsonb_build_object('id',c.id,'label',c.label)) from public.permission_catalog c) else '[]'::jsonb end,
  'profile',coalesce((select jsonb_build_object('id',p.id,'display_name',p.display_name,'birth_date',p.birth_date,'bio',p.bio,'interests',p.interests,'city_id',p.city_id,'avatar_path',p.avatar_path,'allow_connections',p.allow_connections,'status',p.status,'approximate_area',p.approximate_area,'created_at',p.created_at,'updated_at',p.updated_at) from public.profiles p where id=u),'{}'),
  'cities',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'region',c.region,'timezone',c.timezone,'active',c.active) order by name) from public.cities c where c.active or public.irl_permission('manage_settings')),'[]'),
  'categories',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'image',c.image,'description',c.description,'sort_order',c.sort_order,'active',c.active,'image_media_id',c.image_media_id)||jsonb_build_object('image_path',(select a.path from public.media a where a.id=c.image_media_id)) order by sort_order,name) from public.categories c where c.active or public.irl_permission('manage_settings') or public.irl_permission('manage_categories')),'[]'),
  'settings',(select jsonb_build_object('city_id',s.city_id,'default_host',s.default_host,'support_email',s.support_email,'cancellation_policy',s.cancellation_policy,'feature_flags',jsonb_build_object('circles',coalesce((s.feature_flags->>'circles')::boolean,false),'connections',coalesce((s.feature_flags->>'connections')::boolean,false)))||case when public.irl_permission('manage_settings') or public.irl_permission('manage_payments') then jsonb_build_object('payment_provider',s.payment_provider,'payments_enabled',s.payments_enabled) else '{}'::jsonb end from public.platform_settings s where singleton),
  'moments',coalesce((select jsonb_agg(payload order by starts_at) from (
   select m.starts_at,jsonb_build_object('id',m.id,'slug',m.slug,'title',m.title,'description',m.description,'story',m.story,'category_id',m.category_id,'city_id',m.city_id,'approximate_area',m.approximate_area,'venue_name',m.venue_name,'starts_at',m.starts_at,'ends_at',m.ends_at,'capacity',m.capacity,'price_minor',m.price_minor,'currency',m.currency,'payment_required',m.payment_required,'minimum_age',m.minimum_age,'maximum_age',m.maximum_age,'registration_mode',m.registration_mode,'waitlist_enabled',m.waitlist_enabled,'registration_closed',m.registration_closed,'status',m.status,'what_you_do',m.what_you_do,'what_to_expect',m.what_to_expect,'what_to_bring',m.what_to_bring,'suitable_for',m.suitable_for,'organizer',m.organizer,'circle_id',m.circle_id,'cancellation_cutoff_hours',m.cancellation_cutoff_hours,'cancellation_reason',m.cancellation_reason,'published_at',m.published_at,'created_at',m.created_at,'updated_at',m.updated_at)||jsonb_build_object(
    'category_name',c.name,'timezone',(select timezone from public.cities where id=m.city_id),
    'registered_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status in ('confirmed','attended')),
    'pending_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='pending'),
    'waitlist_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='waitlisted'),
    'images',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'media_id',a.id,'path',a.path,'alt',a.alt,'kind',i.kind,'position',i.position) order by case when i.kind='cover' then 0 else 1 end,i.position) from public.moment_images i join public.media a on a.id=i.media_id where i.moment_id=m.id),'[]'),
    'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'moment_id',q.moment_id,'label',q.label,'kind',q.kind,'required',q.required,'options',q.options,'position',q.position) order by q.position) from public.moment_questions q where q.moment_id=m.id),'[]'),
    'location',case when public.irl_location_read(m.id) then (select jsonb_build_object('moment_id',l.moment_id,'address',l.address,'meeting_instructions',l.meeting_instructions) from public.moment_locations l where l.moment_id=m.id) else null end
   ) as payload from public.moments m join public.categories c on c.id=m.category_id
   where m.deleted_at is null and ((m.city_id=city and public.irl_moment_public(m.id)) or public.irl_moment_host())
   order by m.starts_at desc limit 500) z),'[]'),
  'registrations',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'moment_id',r.moment_id,'user_id',r.user_id,'status',r.status,'code',r.code,'approved_at',r.approved_at,'decided_by',r.decided_by,'registered_at',r.registered_at,'updated_at',r.updated_at,'attended_at',r.attended_at,'cancellation_reason',r.cancellation_reason,'terms_accepted_at',r.terms_accepted_at,'moment_snapshot',public.irl_receipt_projection(r.moment_snapshot))||jsonb_build_object('payment_status',coalesce((select case when pay.status='created' then 'pending' when pay.status='partially_refunded' then 'refunded' else pay.status end from public.payments pay where pay.registration_id=r.id order by pay.created_at desc limit 1),'not_required'),'name',p.display_name,'email',case when reg_staff then a.email else null end,'answers',coalesce((select jsonb_agg(jsonb_build_object('registration_id',x.registration_id,'question_id',x.question_id,'question_key',x.question_key,'question_label',x.question_label,'question_kind',x.question_kind,'answer',x.answer)) from public.registration_answers x where x.registration_id=r.id),'[]')) order by r.registered_at desc) from public.registrations r join public.profiles p on p.id=r.user_id join auth.users a on a.id=r.user_id where r.user_id=u or reg_staff),'[]'),
  'saved',coalesce((select jsonb_agg(moment_id) from public.saved_moments where user_id=u),'[]'),
  'circleMemberships',coalesce((select jsonb_agg(circle_id) from public.circle_members where user_id=u),'[]'),
  'circles',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'category_id',c.category_id,'city_id',c.city_id,'image_media_id',c.image_media_id,'organizer',c.organizer,'status',c.status,'created_at',c.created_at,'updated_at',c.updated_at)||jsonb_build_object('category_name',k.name,'image_path',a.path,'member_count',(select count(*) from public.circle_members x where x.circle_id=c.id))) from public.circles c join public.categories k on k.id=c.category_id left join public.media a on a.id=c.image_media_id where public.irl_permission('manage_circles') or exists(select 1 from public.circle_members x where x.circle_id=c.id and x.user_id=u) or (c.city_id=city and public.irl_circle_public(c.id))),'[]'),
  'notifications',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'user_id',n.user_id,'kind',n.kind,'title',n.title,'body',n.body,'link',n.link,'created_at',n.created_at,'read_at',n.read_at) order by n.created_at desc) from (select * from public.notifications where user_id=u order by created_at desc limit 100) n),'[]'),
  'members',case when public.irl_permission('manage_users') or public.irl_is_owner() then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'display_name',p.display_name,'birth_date',p.birth_date,'bio',p.bio,'interests',p.interests,'city_id',p.city_id,'avatar_path',p.avatar_path,'allow_connections',p.allow_connections,'status',p.status,'approximate_area',p.approximate_area,'created_at',p.created_at,'updated_at',p.updated_at,'suspension_reason',p.suspension_reason)||jsonb_build_object('email',a.email)) from public.profiles p join auth.users a on a.id=p.id),'[]') else '[]'::jsonb end,
  'reports',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'reporter_id',r.reporter_id,'moment_id',r.moment_id,'reported_user_id',r.reported_user_id,'reason',r.reason,'status',r.status,'resolution',r.resolution,'resolved_by',r.resolved_by,'created_at',r.created_at,'resolved_at',r.resolved_at) order by created_at desc) from public.reports r where r.reporter_id=u or public.irl_permission('manage_reports')),'[]'),
  'activity',case when public.irl_permission('view_audit_log') then coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'actor_id',l.actor_id,'action',l.action,'entity',l.entity,'entity_id',l.entity_id,'metadata',l.metadata,'created_at',l.created_at) order by created_at desc) from (select * from public.admin_activity_log order by created_at desc limit 200) l),'[]') else '[]'::jsonb end,
  'media',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'bucket',a.bucket,'path',a.path,'mime_type',a.mime_type,'size_bytes',a.size_bytes,'alt',a.alt,'uploaded_by',a.uploaded_by,'created_at',a.created_at,'state',a.state) order by created_at desc) from public.media a where (a.bucket='avatars' and (a.uploaded_by=u or public.irl_permission('manage_users'))) or (a.bucket='moment-media' and (public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles') or public.irl_permission('manage_categories')))),'[]'),
  'admins',case when public.irl_is_owner() or public.irl_permission('manage_admins') then coalesce((select jsonb_agg(jsonb_build_object('user_id',r.user_id,'role',r.role,'active',r.active,'updated_at',r.updated_at)||jsonb_build_object('name',p.display_name,'email',a.email,'permissions',coalesce((select jsonb_agg(permission) from public.admin_permissions x where x.user_id=r.user_id),'[]'))) from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users a on a.id=r.user_id where r.role in ('owner','admin')),'[]') else '[]'::jsonb end,
  'connections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'moment_id',c.moment_id,'requester_id',c.requester_id,'recipient_id',c.recipient_id,'status',c.status,'created_at',c.created_at)||jsonb_build_object('name',p.display_name,'avatarPath',p.avatar_path)) from public.connections c join public.profiles p on p.id=c.recipient_id where c.requester_id=u and public.irl_connection_allowed(c.moment_id,u,c.recipient_id)),'[]'),
  'blocks',coalesce((select jsonb_agg(jsonb_build_object('userId',b.blocked_id,'name',p.display_name)) from public.user_blocks b join public.profiles p on p.id=b.blocked_id where b.blocker_id=u),'[]'),
  'payments',case when public.irl_permission('manage_payments') then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'registration_id',p.registration_id,'amount_minor',p.amount_minor,'currency',p.currency,'provider',p.provider,'status',p.status,'refunded_minor',p.refunded_minor,'created_at',p.created_at,'updated_at',p.updated_at)) from public.payments p),'[]') else '[]'::jsonb end,
  'metrics',jsonb_build_object('users',case when public.irl_permission('manage_users') then (select count(*) from public.profiles) else null end,'revenueMinor',case when public.irl_permission('manage_payments') then (select coalesce(sum(amount_minor-refunded_minor),0) from public.payments where status in ('paid','partially_refunded')) else null end)
 );
 return result;
end $expected$, pattern,'g') with ordinality r(z,ord)) then
 raise exception 'Existing irl_bootstrap_before_suspension(text) differs; stop and inspect. No changes applied.';end if;
select prosrc into actual from pg_proc where oid='public.irl_account_active()'::regprocedure;
 if (select jsonb_agg(z[1] order by ord) from regexp_matches(actual, pattern,'g') with ordinality r(z,ord)) is distinct from
    (select jsonb_agg(z[1] order by ord) from regexp_matches($expected$
 select auth.uid() is not null and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active');
$expected$, pattern,'g') with ordinality r(z,ord)) then
 raise exception 'Existing irl_account_active() differs; stop and inspect. No changes applied.';end if;
select prosrc into actual from pg_proc where oid='public.irl_admin_member(uuid)'::regprocedure;
 if (select jsonb_agg(z[1] order by ord) from regexp_matches(actual, pattern,'g') with ordinality r(z,ord)) is distinct from
    (select jsonb_agg(z[1] order by ord) from regexp_matches($expected$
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
end $expected$, pattern,'g') with ordinality r(z,ord)) then
 raise exception 'Existing irl_admin_member(uuid) differs; stop and inspect. No changes applied.';end if;
select prosrc into actual from pg_proc where oid='public.irl_bootstrap_before_reapplication(text)'::regprocedure;
 if (select jsonb_agg(z[1] order by ord) from regexp_matches(actual, pattern,'g') with ordinality r(z,ord)) is distinct from
    (select jsonb_agg(z[1] order by ord) from regexp_matches($expected$
declare result jsonb; members jsonb;
begin
 result:=public.irl_bootstrap_before_management(p_city_id);
 select coalesce(jsonb_agg(x.payload||jsonb_build_object('role',r.role,'role_active',r.active,'email_confirmed_at',a.email_confirmed_at,'is_owner',exists(select 1 from public.platform_owner o where o.user_id=r.user_id)) order by x.ordinality),'[]'::jsonb) into members
  from jsonb_array_elements(coalesce(result->'members','[]'::jsonb)) with ordinality x(payload,ordinality)
  join public.user_roles r on r.user_id::text=x.payload->>'id' join auth.users a on a.id=r.user_id;
 return jsonb_set(result,'{members}',members);
end $expected$, pattern,'g') with ordinality r(z,ord)) then
 raise exception 'Existing irl_bootstrap_before_reapplication(text) differs; stop and inspect. No changes applied.';end if;
end $guard$;

alter table public.profiles add column auth_user_id uuid, add column auth_deleted_at timestamptz;
update public.profiles set auth_user_id=id;
alter table public.profiles add constraint profiles_auth_user_id_key unique(auth_user_id),
 add constraint profiles_auth_user_id_fkey foreign key(auth_user_id) references auth.users(id) on delete set null,
 add constraint profiles_auth_identity_match check(auth_user_id is null or auth_user_id=id),
 add constraint profiles_auth_lifecycle check((auth_deleted_at is null and auth_user_id is not null) or (auth_deleted_at is not null and auth_user_id is null and status='suspended' and not allow_connections));
alter table public.profiles drop constraint profiles_id_fkey;
CREATE OR REPLACE FUNCTION public.irl_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 insert into public.profiles(id,auth_user_id,display_name,city_id) values(new.id,new.id,left(coalesce(new.raw_user_meta_data->>'full_name',''),60),(select city_id from public.platform_settings where singleton));
 insert into public.user_roles(user_id) values(new.id);
 return new;
end $function$;
CREATE OR REPLACE FUNCTION public.irl_bootstrap_before_suspension(p_city_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); result jsonb; staff boolean; reg_staff boolean; city text;
begin
 staff:=exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id where r.user_id=u and r.role in ('owner','admin') and r.active and p.status='active');
 reg_staff:=public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations');
 city:=coalesce((select id from public.cities where id=p_city_id and active),(select c.id from public.profiles p join public.cities c on c.id=p.city_id and c.active where p.id=u),(select city_id from public.platform_settings where singleton));
 result:=jsonb_build_object(
  'memberId',u,'isAdmin',staff,'isOwner',public.irl_is_owner(),'selectedCity',city,
  'permissions',coalesce((select jsonb_agg(id) from public.permission_catalog where public.irl_permission(id)),'[]'),
  'permissionCatalog',case when public.irl_is_owner() or public.irl_permission('manage_admins') then (select jsonb_agg(jsonb_build_object('id',c.id,'label',c.label)) from public.permission_catalog c) else '[]'::jsonb end,
  'profile',coalesce((select jsonb_build_object('id',p.id,'display_name',p.display_name,'birth_date',p.birth_date,'bio',p.bio,'interests',p.interests,'city_id',p.city_id,'avatar_path',p.avatar_path,'allow_connections',p.allow_connections,'status',p.status,'approximate_area',p.approximate_area,'created_at',p.created_at,'updated_at',p.updated_at) from public.profiles p where id=u),'{}'),
  'cities',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'region',c.region,'timezone',c.timezone,'active',c.active) order by name) from public.cities c where c.active or public.irl_permission('manage_settings')),'[]'),
  'categories',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'image',c.image,'description',c.description,'sort_order',c.sort_order,'active',c.active,'image_media_id',c.image_media_id)||jsonb_build_object('image_path',(select a.path from public.media a where a.id=c.image_media_id)) order by sort_order,name) from public.categories c where c.active or public.irl_permission('manage_settings') or public.irl_permission('manage_categories')),'[]'),
  'settings',(select jsonb_build_object('city_id',s.city_id,'default_host',s.default_host,'support_email',s.support_email,'cancellation_policy',s.cancellation_policy,'feature_flags',jsonb_build_object('circles',coalesce((s.feature_flags->>'circles')::boolean,false),'connections',coalesce((s.feature_flags->>'connections')::boolean,false)))||case when public.irl_permission('manage_settings') or public.irl_permission('manage_payments') then jsonb_build_object('payment_provider',s.payment_provider,'payments_enabled',s.payments_enabled) else '{}'::jsonb end from public.platform_settings s where singleton),
  'moments',coalesce((select jsonb_agg(payload order by starts_at) from (
   select m.starts_at,jsonb_build_object('id',m.id,'slug',m.slug,'title',m.title,'description',m.description,'story',m.story,'category_id',m.category_id,'city_id',m.city_id,'approximate_area',m.approximate_area,'venue_name',m.venue_name,'starts_at',m.starts_at,'ends_at',m.ends_at,'capacity',m.capacity,'price_minor',m.price_minor,'currency',m.currency,'payment_required',m.payment_required,'minimum_age',m.minimum_age,'maximum_age',m.maximum_age,'registration_mode',m.registration_mode,'waitlist_enabled',m.waitlist_enabled,'registration_closed',m.registration_closed,'status',m.status,'what_you_do',m.what_you_do,'what_to_expect',m.what_to_expect,'what_to_bring',m.what_to_bring,'suitable_for',m.suitable_for,'organizer',m.organizer,'circle_id',m.circle_id,'cancellation_cutoff_hours',m.cancellation_cutoff_hours,'cancellation_reason',m.cancellation_reason,'published_at',m.published_at,'created_at',m.created_at,'updated_at',m.updated_at)||jsonb_build_object(
    'category_name',c.name,'timezone',(select timezone from public.cities where id=m.city_id),
    'registered_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status in ('confirmed','attended')),
    'pending_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='pending'),
    'waitlist_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='waitlisted'),
    'images',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'media_id',a.id,'path',a.path,'alt',a.alt,'kind',i.kind,'position',i.position) order by case when i.kind='cover' then 0 else 1 end,i.position) from public.moment_images i join public.media a on a.id=i.media_id where i.moment_id=m.id),'[]'),
    'questions',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'moment_id',q.moment_id,'label',q.label,'kind',q.kind,'required',q.required,'options',q.options,'position',q.position) order by q.position) from public.moment_questions q where q.moment_id=m.id),'[]'),
    'location',case when public.irl_location_read(m.id) then (select jsonb_build_object('moment_id',l.moment_id,'address',l.address,'meeting_instructions',l.meeting_instructions) from public.moment_locations l where l.moment_id=m.id) else null end
   ) as payload from public.moments m join public.categories c on c.id=m.category_id
   where m.deleted_at is null and ((m.city_id=city and public.irl_moment_public(m.id)) or public.irl_moment_host())
   order by m.starts_at desc limit 500) z),'[]'),
  'registrations',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'moment_id',r.moment_id,'user_id',r.user_id,'status',r.status,'code',r.code,'approved_at',r.approved_at,'decided_by',r.decided_by,'registered_at',r.registered_at,'updated_at',r.updated_at,'attended_at',r.attended_at,'cancellation_reason',r.cancellation_reason,'terms_accepted_at',r.terms_accepted_at,'moment_snapshot',public.irl_receipt_projection(r.moment_snapshot))||jsonb_build_object('payment_status',coalesce((select case when pay.status='created' then 'pending' when pay.status='partially_refunded' then 'refunded' else pay.status end from public.payments pay where pay.registration_id=r.id order by pay.created_at desc limit 1),'not_required'),'name',p.display_name,'email',case when reg_staff then a.email else null end,'answers',coalesce((select jsonb_agg(jsonb_build_object('registration_id',x.registration_id,'question_id',x.question_id,'question_key',x.question_key,'question_label',x.question_label,'question_kind',x.question_kind,'answer',x.answer)) from public.registration_answers x where x.registration_id=r.id),'[]')) order by r.registered_at desc) from public.registrations r join public.profiles p on p.id=r.user_id left join auth.users a on a.id=r.user_id where r.user_id=u or reg_staff),'[]'),
  'saved',coalesce((select jsonb_agg(moment_id) from public.saved_moments where user_id=u),'[]'),
  'circleMemberships',coalesce((select jsonb_agg(circle_id) from public.circle_members where user_id=u),'[]'),
  'circles',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'category_id',c.category_id,'city_id',c.city_id,'image_media_id',c.image_media_id,'organizer',c.organizer,'status',c.status,'created_at',c.created_at,'updated_at',c.updated_at)||jsonb_build_object('category_name',k.name,'image_path',a.path,'member_count',(select count(*) from public.circle_members x where x.circle_id=c.id))) from public.circles c join public.categories k on k.id=c.category_id left join public.media a on a.id=c.image_media_id where public.irl_permission('manage_circles') or exists(select 1 from public.circle_members x where x.circle_id=c.id and x.user_id=u) or (c.city_id=city and public.irl_circle_public(c.id))),'[]'),
  'notifications',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'user_id',n.user_id,'kind',n.kind,'title',n.title,'body',n.body,'link',n.link,'created_at',n.created_at,'read_at',n.read_at) order by n.created_at desc) from (select * from public.notifications where user_id=u order by created_at desc limit 100) n),'[]'),
  'members',case when public.irl_permission('manage_users') or public.irl_is_owner() then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'display_name',p.display_name,'birth_date',p.birth_date,'bio',p.bio,'interests',p.interests,'city_id',p.city_id,'avatar_path',p.avatar_path,'allow_connections',p.allow_connections,'status',p.status,'approximate_area',p.approximate_area,'created_at',p.created_at,'updated_at',p.updated_at,'suspension_reason',p.suspension_reason)||jsonb_build_object('email',a.email)) from public.profiles p left join auth.users a on a.id=p.id),'[]') else '[]'::jsonb end,
  'reports',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'reporter_id',r.reporter_id,'moment_id',r.moment_id,'reported_user_id',r.reported_user_id,'reason',r.reason,'status',r.status,'resolution',r.resolution,'resolved_by',r.resolved_by,'created_at',r.created_at,'resolved_at',r.resolved_at) order by created_at desc) from public.reports r where r.reporter_id=u or public.irl_permission('manage_reports')),'[]'),
  'activity',case when public.irl_permission('view_audit_log') then coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'actor_id',l.actor_id,'action',l.action,'entity',l.entity,'entity_id',l.entity_id,'metadata',l.metadata,'created_at',l.created_at) order by created_at desc) from (select * from public.admin_activity_log order by created_at desc limit 200) l),'[]') else '[]'::jsonb end,
  'media',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'bucket',a.bucket,'path',a.path,'mime_type',a.mime_type,'size_bytes',a.size_bytes,'alt',a.alt,'uploaded_by',a.uploaded_by,'created_at',a.created_at,'state',a.state) order by created_at desc) from public.media a where (a.bucket='avatars' and (a.uploaded_by=u or public.irl_permission('manage_users'))) or (a.bucket='moment-media' and (public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles') or public.irl_permission('manage_categories')))),'[]'),
  'admins',case when public.irl_is_owner() or public.irl_permission('manage_admins') then coalesce((select jsonb_agg(jsonb_build_object('user_id',r.user_id,'role',r.role,'active',r.active,'updated_at',r.updated_at)||jsonb_build_object('name',p.display_name,'email',a.email,'permissions',coalesce((select jsonb_agg(permission) from public.admin_permissions x where x.user_id=r.user_id),'[]'))) from public.user_roles r join public.profiles p on p.id=r.user_id left join auth.users a on a.id=r.user_id where r.role in ('owner','admin')),'[]') else '[]'::jsonb end,
  'connections',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'moment_id',c.moment_id,'requester_id',c.requester_id,'recipient_id',c.recipient_id,'status',c.status,'created_at',c.created_at)||jsonb_build_object('name',p.display_name,'avatarPath',p.avatar_path)) from public.connections c join public.profiles p on p.id=c.recipient_id where c.requester_id=u and public.irl_connection_allowed(c.moment_id,u,c.recipient_id)),'[]'),
  'blocks',coalesce((select jsonb_agg(jsonb_build_object('userId',b.blocked_id,'name',p.display_name)) from public.user_blocks b join public.profiles p on p.id=b.blocked_id where b.blocker_id=u),'[]'),
  'payments',case when public.irl_permission('manage_payments') then coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'registration_id',p.registration_id,'amount_minor',p.amount_minor,'currency',p.currency,'provider',p.provider,'status',p.status,'refunded_minor',p.refunded_minor,'created_at',p.created_at,'updated_at',p.updated_at)) from public.payments p),'[]') else '[]'::jsonb end,
  'metrics',jsonb_build_object('users',case when public.irl_permission('manage_users') then (select count(*) from public.profiles) else null end,'revenueMinor',case when public.irl_permission('manage_payments') then (select coalesce(sum(amount_minor-refunded_minor),0) from public.payments where status in ('paid','partially_refunded')) else null end)
 );
 return result;
end $function$;
CREATE OR REPLACE FUNCTION public.irl_account_active()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='active' and p.auth_deleted_at is null and exists(select 1 from auth.users a where a.id=p.auth_user_id));
$function$;
CREATE OR REPLACE FUNCTION public.irl_admin_member(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.profiles; answer_access boolean; result jsonb;
begin
 perform public.irl_require_permission('manage_users');
 select * into p from public.profiles where id=p_user;
 if not found then raise exception 'Member not found.'; end if;
 answer_access:=public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations');
 result:=jsonb_build_object(
  'profile',(select jsonb_build_object('id',p.id,'name',p.display_name,'avatarPath',p.avatar_path,'email',a.email,'emailVerifiedAt',a.email_confirmed_at,'createdAt',p.created_at,'updatedAt',p.updated_at,'status',p.status,'suspensionReason',p.suspension_reason,'role',r.role,'roleActive',r.active,'isOwner',exists(select 1 from public.platform_owner o where o.user_id=p.id),'birthDate',p.birth_date,'bio',p.bio,'area',p.approximate_area,'cityId',p.city_id,'cityName',(select name from public.cities where id=p.city_id),'interests',p.interests,'allowConnections',p.allow_connections) from public.user_roles r left join auth.users a on a.id=r.user_id where r.user_id=p.id),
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
end $function$;
CREATE OR REPLACE FUNCTION public.irl_bootstrap_before_reapplication(p_city_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; members jsonb;
begin
 result:=public.irl_bootstrap_before_management(p_city_id);
 select coalesce(jsonb_agg(x.payload||jsonb_build_object('role',r.role,'role_active',r.active,'email_confirmed_at',a.email_confirmed_at,'is_owner',exists(select 1 from public.platform_owner o where o.user_id=r.user_id)) order by x.ordinality),'[]'::jsonb) into members
  from jsonb_array_elements(coalesce(result->'members','[]'::jsonb)) with ordinality x(payload,ordinality)
  join public.user_roles r on r.user_id::text=x.payload->>'id' left join auth.users a on a.id=r.user_id;
 return jsonb_set(result,'{members}',members);
end $function$;
create function public.irl_guard_retained_profile() returns trigger
language plpgsql security definer set search_path='' as $body$
begin
 if TG_OP='DELETE' then
  if old.auth_deleted_at is not null then raise exception 'Deleted-account history must be retained.';end if;
  return old;
 end if;
 if TG_OP='UPDATE' and old.auth_deleted_at is not null then
  if to_jsonb(new) is distinct from to_jsonb(old) then raise exception 'This login account was deleted. Its historical profile cannot be restored or changed.';end if;
  return new;
 end if;
 if TG_OP='INSERT' and (new.auth_deleted_at is not null or new.auth_user_id is distinct from new.id) then raise exception 'A new profile must belong to its real Auth account.';end if;
 return new;
end $body$;
revoke all on function public.irl_guard_retained_profile() from public,anon,authenticated;
create trigger irl_retained_profile_guard before insert or update or delete on public.profiles
 for each row execute function public.irl_guard_retained_profile();

create function public.irl_retain_deleted_auth_user() returns trigger
language plpgsql security definer set search_path='' as $body$
begin
 if exists(select 1 from public.platform_owner where user_id=old.id) or exists(select 1 from public.user_roles where user_id=old.id and role='owner') then
  raise exception 'The protected platform Owner cannot be deleted.';
 end if;
 -- Do not bypass hosted Storage ownership checks or modify Storage metadata.
 if exists(select 1 from storage.objects s where to_jsonb(s)->>'owner_id'=old.id::text or to_jsonb(s)->>'owner'=old.id::text) then
  raise exception 'This account owns Storage files. Preserve or remove them through the Storage API before deleting the account.';
 end if;
 if not exists(select 1 from public.profiles where id=old.id and auth_user_id=old.id and auth_deleted_at is null) then
  raise exception 'Expected live profile missing; stop and inspect before deleting this Auth user.';
 end if;
 update public.profiles set auth_user_id=null,auth_deleted_at=clock_timestamp(),display_name='Deleted member',birth_date=null,bio='',interests='{}',city_id=null,approximate_area='',avatar_path=null,allow_connections=false,status='suspended',suspension_reason='Login account deleted. Historical records retained; access cannot be restored.',updated_at=clock_timestamp() where id=old.id;
 delete from public.admin_permissions where user_id=old.id;
 update public.user_roles set role='member',active=false,updated_at=clock_timestamp() where user_id=old.id;
 insert into public.admin_activity_log(actor_id,action,entity,entity_id,metadata)
 values(null,'auth_account_deleted_history_retained','profile',old.id::text,jsonb_build_object('origin','supabase_auth_delete','databaseSessionRole',session_user,'profileAnonymized',true,'historyRetained',true));
 return old;
end $body$;
revoke all on function public.irl_retain_deleted_auth_user() from public,anon,authenticated;
create trigger irl_retain_auth_user_before_delete before delete on auth.users
 for each row execute function public.irl_retain_deleted_auth_user();
-- CREATE OR REPLACE above retains existing function owners and grants.
-- New columns have no client SELECT grants; all prior RLS, bucket and gateway policies remain.
commit;
