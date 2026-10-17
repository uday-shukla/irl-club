begin;

create function public.irl_is_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.platform_owner o join public.profiles p on p.id=o.user_id where o.user_id=auth.uid() and p.status='active')
$$;
create function public.irl_permission(p_permission text) returns boolean language sql stable security definer set search_path='' as $$
 select public.irl_is_owner() or exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id join public.admin_permissions a on a.user_id=r.user_id where r.user_id=auth.uid() and r.role='admin' and r.active and p.status='active' and a.permission=p_permission)
$$;
create function public.irl_require_member() returns uuid language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null then raise exception 'Sign in to continue.'; end if;
 if not exists(select 1 from auth.users where id=u and email_confirmed_at is not null) then raise exception 'Verify your email before continuing.'; end if;
 if not exists(select 1 from public.profiles where id=u and status='active') then raise exception 'Your account is suspended. Contact the club for help.'; end if;
 return u;
end $$;
create function public.irl_require_permission(p_permission text) returns void language plpgsql stable security definer set search_path='' as $$
begin
 perform public.irl_require_member();
 if not public.irl_permission(p_permission) then raise exception 'You do not have permission for this action.'; end if;
end $$;
create function public.irl_log(p_action text,p_entity text,p_id text,p_metadata jsonb default '{}') returns void language sql security definer set search_path='' as $$
 insert into public.admin_activity_log(actor_id,action,entity,entity_id,metadata) values(auth.uid(),p_action,p_entity,p_id,p_metadata)
$$;
create function public.irl_notify(p_user uuid,p_kind text,p_title text,p_body text default '',p_link text default '/my-moments') returns void language sql security definer set search_path='' as $$
 insert into public.notifications(user_id,kind,title,body,link) values(p_user,p_kind,p_title,p_body,p_link)
$$;
create function public.irl_eligible(p_user uuid,p_moment uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select p.status='active' and (m.minimum_age is null and m.maximum_age is null or p.birth_date is not null and (m.minimum_age is null or extract(year from age((m.starts_at at time zone c.timezone)::date,p.birth_date))>=m.minimum_age) and (m.maximum_age is null or extract(year from age((m.starts_at at time zone c.timezone)::date,p.birth_date))<=m.maximum_age)) from public.profiles p join public.moments m on m.id=p_moment join public.cities c on c.id=m.city_id where p.id=p_user),false)
$$;
create function public.irl_sync_capacity(p_moment uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.moments; n integer;
begin
 select * into m from public.moments where id=p_moment for update;
 if m.status not in ('published','full') or m.registration_closed then return; end if;
 select count(*) into n from public.registrations where moment_id=p_moment and status in ('confirmed','attended');
 update public.moments set status=case when n>=m.capacity then 'full' else 'published' end where id=p_moment;
end $$;
create function public.irl_promote_waitlist(p_moment uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.moments; r public.registrations; n integer;
begin
 select * into m from public.moments where id=p_moment for update;
 if m.status not in ('published','full') or m.registration_closed or m.starts_at<=now() then return; end if;
 select count(*) into n from public.registrations where moment_id=p_moment and status in ('confirmed','attended');
 for r in select * from public.registrations where moment_id=p_moment and status='waitlisted' and approved_at is not null order by registered_at,id for update loop
  exit when n>=m.capacity;
  if not public.irl_eligible(r.user_id,p_moment) then continue; end if;
  update public.registrations set status='confirmed',updated_at=now() where id=r.id;
  perform public.irl_notify(r.user_id,'registration_approved','A place opened up.',m.title||' is now confirmed.','/moments/'||m.slug);
  perform public.irl_log('waitlist_promoted','registration',r.id::text);
  n:=n+1;
 end loop;
 perform public.irl_sync_capacity(p_moment);
end $$;
create function public.irl_avatar_allowed(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_user=auth.uid() or public.irl_permission('manage_users') or exists(
  select 1 from public.profiles a,public.profiles b
  where a.id=auth.uid() and b.id=p_user and a.allow_connections and b.allow_connections and a.status='active' and b.status='active'
  and not exists(select 1 from public.user_blocks x where (x.blocker_id=a.id and x.blocked_id=b.id) or (x.blocker_id=b.id and x.blocked_id=a.id))
  and (exists(select 1 from public.connections x where x.requester_id=a.id and x.recipient_id=b.id and x.status='connected')
       or exists(select 1 from public.registrations ra join public.registrations rb on rb.moment_id=ra.moment_id where ra.user_id=a.id and rb.user_id=b.id and ra.status='attended' and rb.status='attended')))
$$;
create function public.irl_peers(p_moment uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.irl_require_member(); result jsonb;
begin
 if not coalesce((select (feature_flags->>'connections')::boolean from public.platform_settings where singleton),false) then return '[]'; end if;
 if not exists(select 1 from public.registrations where user_id=u and moment_id=p_moment and status='attended') then raise exception 'Connections open after you attend this Moment.'; end if;
 if not exists(select 1 from public.profiles where id=u and allow_connections) then return '[]'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'avatarPath',p.avatar_path,'chosen',exists(select 1 from public.connections x where x.requester_id=u and x.recipient_id=p.id and x.moment_id=p_moment),'mutual',exists(select 1 from public.connections x where x.requester_id=u and x.recipient_id=p.id and x.status='connected' and x.moment_id=p_moment))), '[]') into result
 from public.profiles p join public.registrations r on r.user_id=p.id and r.moment_id=p_moment and r.status='attended'
 where p.id<>u and p.allow_connections and p.status='active' and not exists(select 1 from public.user_blocks b where (b.blocker_id=u and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=u));
 return result;
end $$;

create function public.irl_bootstrap(p_city_id text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb; staff boolean; reg_staff boolean; city text;
begin
 staff:=exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id where r.user_id=u and r.role in ('owner','admin') and r.active and p.status='active');
 reg_staff:=public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations');
 city:=coalesce(p_city_id,(select city_id from public.profiles where id=u),(select city_id from public.platform_settings where singleton));
 result:=jsonb_build_object(
  'memberId',u,'isAdmin',staff,'isOwner',public.irl_is_owner(),'selectedCity',city,
  'permissions',coalesce((select jsonb_agg(id) from public.permission_catalog where public.irl_permission(id)),'[]'),
  'permissionCatalog',case when public.irl_is_owner() or public.irl_permission('manage_admins') then (select jsonb_agg(to_jsonb(c)) from public.permission_catalog c) else '[]'::jsonb end,
  'profile',coalesce((select to_jsonb(p) from public.profiles p where id=u),'{}'),
  'cities',coalesce((select jsonb_agg(to_jsonb(c) order by name) from public.cities c where c.active or staff),'[]'),
  'categories',coalesce((select jsonb_agg(to_jsonb(c) order by sort_order,name) from public.categories c where c.active or staff),'[]'),
  'settings',(select to_jsonb(s) from public.platform_settings s where singleton),
  'moments',coalesce((select jsonb_agg(payload order by starts_at) from (
   select m.starts_at,to_jsonb(m)||jsonb_build_object(
    'category_name',c.name,
    'registered_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status in ('confirmed','attended')),
    'pending_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='pending'),
    'waitlist_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='waitlisted'),
    'images',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'media_id',a.id,'path',a.path,'alt',a.alt,'kind',i.kind,'position',i.position) order by case when i.kind='cover' then 0 else 1 end,i.position) from public.moment_images i join public.media a on a.id=i.media_id where i.moment_id=m.id),'[]'),
    'questions',coalesce((select jsonb_agg(to_jsonb(q) order by q.position) from public.moment_questions q where q.moment_id=m.id),'[]'),
    'location',case when public.irl_permission('manage_moments') or reg_staff or exists(select 1 from public.registrations r where r.moment_id=m.id and r.user_id=u and r.status in ('confirmed','attended')) then (select to_jsonb(l) from public.moment_locations l where l.moment_id=m.id) else null end
   ) as payload from public.moments m join public.categories c on c.id=m.category_id
   where ((m.city_id=city and m.status<>'draft' and m.published_at is not null)
     or exists(select 1 from public.registrations r where r.moment_id=m.id and r.user_id=u)
     or public.irl_permission('manage_moments') or public.irl_permission('publish_moments') or reg_staff)
   order by m.starts_at desc limit 500) z),'[]'),
  'registrations',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('name',p.display_name,'email',case when reg_staff then a.email else null end,'answers',coalesce((select jsonb_agg(to_jsonb(x)) from public.registration_answers x where x.registration_id=r.id),'[]')) order by r.registered_at desc) from public.registrations r join public.profiles p on p.id=r.user_id join auth.users a on a.id=r.user_id where r.user_id=u or reg_staff),'[]'),
  'saved',coalesce((select jsonb_agg(moment_id) from public.saved_moments where user_id=u),'[]'),
  'circleMemberships',coalesce((select jsonb_agg(circle_id) from public.circle_members where user_id=u),'[]'),
  'circles',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('category_name',k.name,'image_path',a.path,'member_count',(select count(*) from public.circle_members x where x.circle_id=c.id))) from public.circles c join public.categories k on k.id=c.category_id left join public.media a on a.id=c.image_media_id where public.irl_permission('manage_circles') or exists(select 1 from public.circle_members x where x.circle_id=c.id and x.user_id=u) or (c.city_id=city and c.status='active' and exists(select 1 from public.moments m where m.circle_id=c.id and m.published_at is not null and m.status in ('published','full','completed')))),'[]'),
  'notifications',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from (select * from public.notifications where user_id=u order by created_at desc limit 100) n),'[]'),
  'members',case when public.irl_permission('manage_users') or public.irl_is_owner() then coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('email',a.email)) from public.profiles p join auth.users a on a.id=p.id),'[]') else '[]'::jsonb end,
  'reports',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.reports r where r.reporter_id=u or public.irl_permission('manage_reports')),'[]'),
  'activity',case when public.irl_permission('view_audit_log') then coalesce((select jsonb_agg(to_jsonb(l) order by created_at desc) from (select * from public.admin_activity_log order by created_at desc limit 200) l),'[]') else '[]'::jsonb end,
  'media',coalesce((select jsonb_agg(to_jsonb(a) order by created_at desc) from public.media a where a.uploaded_by=u or (a.bucket='moment-media' and (public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles'))) or (a.bucket='avatars' and public.irl_permission('manage_users'))),'[]'),
  'admins',case when public.irl_is_owner() or public.irl_permission('manage_admins') then coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('name',p.display_name,'email',a.email,'permissions',coalesce((select jsonb_agg(permission) from public.admin_permissions x where x.user_id=r.user_id),'[]'))) from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users a on a.id=r.user_id where r.role in ('owner','admin')),'[]') else '[]'::jsonb end,
  'connections',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('name',p.display_name,'avatarPath',p.avatar_path)) from public.connections c join public.profiles p on p.id=c.recipient_id where c.requester_id=u and p.status='active' and not exists(select 1 from public.user_blocks b where (b.blocker_id=u and b.blocked_id=c.recipient_id) or (b.blocker_id=c.recipient_id and b.blocked_id=u))),'[]'),
  'blocks',coalesce((select jsonb_agg(jsonb_build_object('userId',b.blocked_id,'name',p.display_name)) from public.user_blocks b join public.profiles p on p.id=b.blocked_id where b.blocker_id=u),'[]'),
  'payments',case when public.irl_permission('manage_payments') then coalesce((select jsonb_agg(to_jsonb(p)) from public.payments p),'[]') else '[]'::jsonb end,
  'metrics',jsonb_build_object('users',case when public.irl_permission('manage_users') then (select count(*) from public.profiles) else null end,'revenueMinor',case when public.irl_permission('manage_payments') then (select coalesce(sum(amount_minor-refunded_minor),0) from public.payments where status in ('paid','partially_refunded')) else null end)
 );
 return result;
end $$;

-- Internal definer functions are intentionally not callable through PostgREST.
revoke all on function public.irl_is_owner(),public.irl_permission(text),public.irl_require_member(),public.irl_require_permission(text),public.irl_log(text,text,text,jsonb),public.irl_notify(uuid,text,text,text,text),public.irl_eligible(uuid,uuid),public.irl_sync_capacity(uuid),public.irl_promote_waitlist(uuid),public.irl_avatar_allowed(uuid),public.irl_peers(uuid),public.irl_bootstrap(text) from public,anon,authenticated;
grant execute on function public.irl_is_owner(),public.irl_permission(text),public.irl_avatar_allowed(uuid) to anon,authenticated;
grant execute on function public.irl_bootstrap(text) to anon,authenticated;
grant execute on function public.irl_peers(uuid) to authenticated;
commit;
