-- Ready-to-connect V1: explicit RPC projections and fail-closed future column privileges.
-- Apply after 006. Settings contain public configuration only; secrets belong outside public schema.
begin;
create function public.irl_receipt_projection(p_receipt jsonb) returns jsonb language sql immutable security definer set search_path='' as $$
 select jsonb_build_object('title',p_receipt->'title','slug',p_receipt->'slug','startsAt',p_receipt->'startsAt','endsAt',p_receipt->'endsAt','timezone',p_receipt->'timezone','area',p_receipt->'area','venue',p_receipt->'venue','cost',p_receipt->'cost','currency',p_receipt->'currency','status',p_receipt->'status','cancellationCutoffHours',p_receipt->'cancellationCutoffHours');
$$;
revoke all on function public.irl_receipt_projection(jsonb) from public,anon,authenticated;

-- Preserve transactional validation internally; expose only versioned acknowledgement fields.
alter function public.irl_action(jsonb) rename to irl_action_internal;
revoke all on function public.irl_action_internal(jsonb) from public,anon,authenticated;
create function public.irl_action(p_action jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; r jsonb;
begin
 result:=public.irl_action_internal(p_action);
 if result ? 'registration' then
  r:=result->'registration';
  return jsonb_build_object('ok',result->'ok','registration',jsonb_build_object('id',r->'id','moment_id',r->'moment_id','user_id',r->'user_id','status',r->'status','code',r->'code','approved_at',r->'approved_at','decided_by',r->'decided_by','registered_at',r->'registered_at','updated_at',r->'updated_at','attended_at',r->'attended_at','cancellation_reason',r->'cancellation_reason','terms_accepted_at',r->'terms_accepted_at','moment_snapshot',public.irl_receipt_projection(r->'moment_snapshot')));
 end if;
 return jsonb_build_object('ok',result->'ok','entityId',result->'entityId');
end $$;
revoke all on function public.irl_action(jsonb) from public,anon,authenticated;
grant execute on function public.irl_action(jsonb) to authenticated;

create or replace function public.irl_bootstrap(p_city_id text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
   where (m.city_id=city and public.irl_moment_public(m.id)) or public.irl_moment_host()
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
end $$;


-- Explicit column grants also protect direct REST reads when a private column is added later.
revoke select on public.cities from anon,authenticated;
grant select (id,name,region,timezone,active) on public.cities to anon,authenticated;
revoke select on public.categories from anon,authenticated;
grant select (id,name,image,description,sort_order,active,image_media_id) on public.categories to anon,authenticated;
revoke select on public.profiles from anon,authenticated;
grant select (id,display_name,birth_date,bio,interests,city_id,avatar_path,allow_connections,status,approximate_area,created_at,updated_at,suspension_reason) on public.profiles to authenticated;
revoke select on public.user_roles from anon,authenticated;
grant select (user_id,role,active,updated_at) on public.user_roles to authenticated;
revoke select on public.permission_catalog from anon,authenticated;
grant select (id,label) on public.permission_catalog to authenticated;
revoke select on public.admin_permissions from anon,authenticated;
grant select (user_id,permission) on public.admin_permissions to authenticated;
revoke select on public.platform_settings from anon,authenticated;
-- JSON configuration is available only through the field-projected RPC.
grant select (city_id,default_host,support_email,cancellation_policy) on public.platform_settings to anon,authenticated;
revoke select on public.media from anon,authenticated;
grant select (id,bucket,path,mime_type,size_bytes,alt,uploaded_by,created_at,state) on public.media to authenticated;
revoke select on public.circles from anon,authenticated;
grant select (id,name,description,category_id,city_id,image_media_id,organizer,status,created_at,updated_at) on public.circles to anon,authenticated;
revoke select on public.moments from anon,authenticated;
grant select (id,slug,title,description,story,category_id,city_id,approximate_area,venue_name,starts_at,ends_at,capacity,price_minor,currency,payment_required,minimum_age,maximum_age,registration_mode,waitlist_enabled,registration_closed,status,what_you_do,what_to_expect,what_to_bring,suitable_for,organizer,circle_id,cancellation_cutoff_hours,cancellation_reason,published_at,created_at,updated_at) on public.moments to anon,authenticated;
revoke select on public.moment_locations from anon,authenticated;
grant select (moment_id,address,meeting_instructions) on public.moment_locations to authenticated;
revoke select on public.moment_images from anon,authenticated;
grant select (id,moment_id,media_id,kind,position) on public.moment_images to anon,authenticated;
revoke select on public.moment_questions from anon,authenticated;
grant select (id,moment_id,label,kind,required,options,position) on public.moment_questions to anon,authenticated;
revoke select on public.registrations from anon,authenticated;
-- Raw receipt JSON must not bypass irl_receipt_projection when new keys are introduced.
grant select (id,moment_id,user_id,status,code,approved_at,decided_by,registered_at,updated_at,attended_at,cancellation_reason,terms_accepted_at) on public.registrations to anon,authenticated;
revoke select on public.registration_answers from anon,authenticated;
grant select (registration_id,question_id,question_key,question_label,question_kind,answer) on public.registration_answers to authenticated;
revoke select on public.saved_moments from anon,authenticated;
grant select (user_id,moment_id,created_at) on public.saved_moments to authenticated;
revoke select on public.circle_members from anon,authenticated;
grant select (user_id,circle_id,joined_at) on public.circle_members to anon,authenticated;
revoke select on public.connections from anon,authenticated;
grant select (id,moment_id,requester_id,recipient_id,status,created_at) on public.connections to authenticated;
revoke select on public.user_blocks from anon,authenticated;
grant select (blocker_id,blocked_id,created_at) on public.user_blocks to authenticated;
revoke select on public.reports from anon,authenticated;
grant select (id,reporter_id,moment_id,reported_user_id,reason,status,resolution,resolved_by,created_at,resolved_at) on public.reports to authenticated;
revoke select on public.notifications from anon,authenticated;
grant select (id,user_id,kind,title,body,link,created_at,read_at) on public.notifications to authenticated;
revoke select on public.payments from anon,authenticated;
grant select (id,registration_id,amount_minor,currency,provider,status,refunded_minor,created_at,updated_at) on public.payments to authenticated;
revoke select on public.feedback from anon,authenticated;
grant select (registration_id,rating,note,created_at) on public.feedback to authenticated;
revoke select on public.admin_activity_log from anon,authenticated;
grant select (id,actor_id,action,entity,entity_id,metadata,created_at) on public.admin_activity_log to authenticated;
revoke all on function public.irl_bootstrap(text) from public,anon,authenticated;
grant execute on function public.irl_bootstrap(text) to anon,authenticated;
commit;
