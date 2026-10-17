-- Upgrade after 001–004. Preserve records; never rerun the original migrations.
begin;
alter table public.profiles add column approximate_area text not null default '' check(length(approximate_area)<=120);
alter table public.categories add column image_media_id uuid references public.media(id) on delete restrict;
create index category_media_reference on public.categories(image_media_id);
alter table public.registrations add column moment_snapshot jsonb not null default '{}';

create function public.irl_moment_public(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.moments where id=p_id and published_at is not null and status in ('published','full','completed'))
$$;
create function public.irl_moment_host() returns boolean language sql stable security definer set search_path='' as $$
 select public.irl_permission('manage_moments') or public.irl_permission('publish_moments') or public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations')
$$;
create function public.irl_moment_read(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.irl_moment_public(p_id) or public.irl_moment_host()
$$;
create function public.irl_location_read(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.irl_moment_host() or (public.irl_moment_public(p_id) and exists(select 1 from public.registrations where moment_id=p_id and user_id=auth.uid() and status in ('confirmed','attended')))
$$;
create function public.irl_circle_public(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select feature_flags->>'circles'='true' from public.platform_settings where singleton),false) and exists(select 1 from public.circles c where c.id=p_id and c.status='active' and exists(select 1 from public.moments m where m.circle_id=c.id and public.irl_moment_public(m.id)))
$$;
create function public.irl_circle_read(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.irl_permission('manage_circles') or public.irl_circle_public(p_id) or exists(select 1 from public.circle_members where circle_id=p_id and user_id=auth.uid())
$$;
create function public.irl_connection_allowed(p_moment uuid,p_a uuid,p_b uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_a<>p_b and public.irl_moment_public(p_moment)
 and coalesce((select feature_flags->>'connections'='true' from public.platform_settings where singleton),false)
 and exists(select 1 from public.profiles where id=p_a and status='active' and allow_connections)
 and exists(select 1 from public.profiles where id=p_b and status='active' and allow_connections)
 and exists(select 1 from public.registrations where moment_id=p_moment and user_id=p_a and status='attended')
 and exists(select 1 from public.registrations where moment_id=p_moment and user_id=p_b and status='attended')
 and not exists(select 1 from public.user_blocks where (blocker_id=p_a and blocked_id=p_b) or (blocker_id=p_b and blocked_id=p_a))
$$;
create or replace function public.irl_avatar_allowed(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select p_user=auth.uid() or public.irl_permission('manage_users') or exists(select 1 from public.registrations a join public.registrations b on b.moment_id=a.moment_id where a.user_id=auth.uid() and b.user_id=p_user and public.irl_connection_allowed(a.moment_id,a.user_id,b.user_id))
$$;
create function public.irl_media_read(p_bucket text,p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select case when p_bucket='avatars' then
  split_part(p_path,'/',1)=auth.uid()::text or public.irl_permission('manage_users') or exists(select 1 from public.profiles where avatar_path=p_path and public.irl_avatar_allowed(id))
 when p_bucket='moment-media' then
  public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles') or public.irl_permission('manage_categories')
  or exists(select 1 from public.media a where a.bucket=p_bucket and a.path=p_path and a.state='ready' and (
   exists(select 1 from public.moment_images i where i.media_id=a.id and public.irl_moment_read(i.moment_id))
   or exists(select 1 from public.circles c where c.image_media_id=a.id and public.irl_circle_read(c.id))
   or exists(select 1 from public.categories c where c.image_media_id=a.id and c.active)))
 else false end
$$;

-- Receipts contain previously public facts, never current private photos, addresses or questions.
create function public.irl_public_receipt(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('title',m.title,'slug',m.slug,'startsAt',m.starts_at,'endsAt',m.ends_at,'timezone',c.timezone,'area',m.approximate_area,'venue',m.venue_name,'cost',m.price_minor/100.0,'currency',m.currency,'status',m.status,'cancellationCutoffHours',m.cancellation_cutoff_hours)
 from public.moments m join public.cities c on c.id=m.city_id where m.id=p_id and public.irl_moment_public(m.id)
$$;
create function public.irl_registration_receipt() returns trigger language plpgsql security definer set search_path='' as $$
declare snapshot jsonb;
begin
 snapshot:=public.irl_public_receipt(new.moment_id);
 if snapshot is not null then new.moment_snapshot:=snapshot;
 elsif TG_OP='UPDATE' then new.moment_snapshot:=old.moment_snapshot||jsonb_build_object('status',case when (select status from public.moments where id=new.moment_id)='cancelled' then 'cancelled' else 'unavailable' end);
 end if;
 return new;
end $$;
update public.registrations r set moment_snapshot=coalesce(public.irl_public_receipt(r.moment_id),jsonb_build_object('title','Your previous Moment','status',case when m.status='cancelled' then 'cancelled' else 'unavailable' end)) from public.moments m where m.id=r.moment_id;
create trigger registration_receipt before insert or update on public.registrations for each row execute function public.irl_registration_receipt();
create function public.irl_refresh_receipts() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.irl_moment_public(new.id) then
  update public.registrations set moment_snapshot=public.irl_public_receipt(new.id) where moment_id=new.id;
 else
  update public.registrations set moment_snapshot=moment_snapshot||jsonb_build_object('status',case when new.status='cancelled' then 'cancelled' else 'unavailable' end) where moment_id=new.id;
 end if;
 if new.status not in ('published','full','completed') then delete from public.connections where moment_id=new.id; end if;
 return new;
end $$;
create trigger refresh_moment_receipts after update on public.moments for each row execute function public.irl_refresh_receipts();
create function public.irl_prune_attendance_connections() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status<>'attended' then delete from public.connections where moment_id=new.moment_id and (requester_id=new.user_id or recipient_id=new.user_id); end if;
 return new;
end $$;
create trigger prune_attendance_connections after update of status on public.registrations for each row execute function public.irl_prune_attendance_connections();
delete from public.connections where not public.irl_connection_allowed(moment_id,requester_id,recipient_id);
-- Old notifications may have copied a title edited while a Moment was private.
update public.notifications set body='Check My Moments for your booking status.',link='/my-moments' where kind in ('moment_updated','moment_cancelled','registration_cancelled','registration_declined','registration_approved');

-- Convert earlier uploaded category paths where recoverable. Keep bundled photographs.
update public.categories c set image_media_id=a.id,image='' from public.media a where a.bucket='moment-media' and (c.image=a.path or c.image like '%/storage/v1/object/public/moment-media/'||a.path);
update public.categories set image='' where image_media_id is null and image<>'' and image !~ '^/images/[a-z0-9-]+\.webp$';

drop policy moments_read on public.moments;
create policy moments_read on public.moments for select using(public.irl_moment_read(id));
drop policy locations_private_read on public.moment_locations;
create policy locations_private_read on public.moment_locations for select to authenticated using(public.irl_location_read(moment_id));
drop policy moment_images_read on public.moment_images;
create policy moment_images_read on public.moment_images for select using(public.irl_moment_read(moment_id));
drop policy moment_questions_read on public.moment_questions;
create policy moment_questions_read on public.moment_questions for select using(public.irl_moment_read(moment_id));
drop policy circles_read on public.circles;
create policy circles_read on public.circles for select using(public.irl_circle_read(id));
drop policy connections_private_read on public.connections;
create policy connections_private_read on public.connections for select to authenticated using(requester_id=auth.uid() and public.irl_connection_allowed(moment_id,requester_id,recipient_id));
drop policy media_private_metadata_read on public.media;
create policy media_private_metadata_read on public.media for select to authenticated using(
 (bucket='avatars' and (uploaded_by=auth.uid() or public.irl_permission('manage_users')))
 or (bucket='moment-media' and (public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles') or public.irl_permission('manage_categories'))));
update storage.buckets set public=false where id in ('moment-media','avatars');
drop policy irl_image_select on storage.objects;
create policy irl_image_select on storage.objects for select to anon,authenticated using(public.irl_media_read(bucket_id,name));

revoke all on function public.irl_moment_public(uuid),public.irl_moment_host(),public.irl_moment_read(uuid),public.irl_location_read(uuid),public.irl_circle_public(uuid),public.irl_circle_read(uuid),public.irl_connection_allowed(uuid,uuid,uuid),public.irl_media_read(text,text),public.irl_public_receipt(uuid),public.irl_registration_receipt(),public.irl_refresh_receipts(),public.irl_prune_attendance_connections() from public,anon,authenticated;
grant execute on function public.irl_moment_public(uuid),public.irl_moment_host(),public.irl_moment_read(uuid),public.irl_location_read(uuid),public.irl_circle_public(uuid),public.irl_circle_read(uuid),public.irl_connection_allowed(uuid,uuid,uuid),public.irl_media_read(text,text) to anon,authenticated;
-- An existing installation pauses its old RPCs until migration 006 is applied.
revoke execute on function public.irl_bootstrap(text),public.irl_action(jsonb),public.irl_peers(uuid) from anon,authenticated;
commit;
