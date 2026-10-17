begin;
-- No direct client writes: validated RPCs own all business transitions.
revoke all on all tables in schema public from anon,authenticated;
revoke all on all sequences in schema public from anon,authenticated;
revoke create on schema public from public,anon,authenticated;
grant usage on schema public to anon,authenticated;
-- Needed to evaluate public-table policies; no anon SELECT policy exposes private rows.
grant select on public.registrations,public.circle_members to anon;
grant select on public.cities,public.categories,public.platform_settings,public.moments,public.moment_images,public.moment_questions,public.circles to anon,authenticated;
grant select on public.profiles,public.user_roles,public.permission_catalog,public.admin_permissions,public.media,public.moment_locations,public.registrations,public.registration_answers,public.saved_moments,public.circle_members,public.connections,public.user_blocks,public.reports,public.notifications,public.payments,public.feedback,public.admin_activity_log to authenticated;

do $$ declare t text;begin
 foreach t in array array['cities','categories','profiles','platform_owner','user_roles','permission_catalog','admin_permissions','platform_settings','media','circles','moments','moment_locations','moment_images','moment_questions','registrations','registration_answers','saved_moments','circle_members','connections','user_blocks','reports','notifications','payments','feedback','admin_activity_log'] loop
  execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;
create policy cities_read on public.cities for select using(active or public.irl_permission('manage_settings'));
create policy categories_read on public.categories for select using(active or public.irl_permission('manage_categories'));
create policy settings_read on public.platform_settings for select using(true);
create policy profile_private_read on public.profiles for select to authenticated using(id=auth.uid() or public.irl_permission('manage_users'));
create policy roles_private_read on public.user_roles for select to authenticated using(user_id=auth.uid() or public.irl_permission('manage_admins'));
create policy permissions_catalog_read on public.permission_catalog for select to authenticated using(true);
create policy assigned_permissions_read on public.admin_permissions for select to authenticated using(user_id=auth.uid() or public.irl_permission('manage_admins'));
create policy moments_read on public.moments for select using(
 (status<>'draft' and published_at is not null) or public.irl_permission('manage_moments') or public.irl_permission('publish_moments') or public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations')
 or exists(select 1 from public.registrations r where r.moment_id=moments.id and r.user_id=auth.uid()));
create policy locations_private_read on public.moment_locations for select to authenticated using(
 public.irl_permission('manage_moments') or public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations')
 or exists(select 1 from public.registrations r where r.moment_id=moment_locations.moment_id and r.user_id=auth.uid() and r.status in ('confirmed','attended')));
create policy moment_images_read on public.moment_images for select using(exists(select 1 from public.moments m where m.id=moment_images.moment_id));
create policy moment_questions_read on public.moment_questions for select using(exists(select 1 from public.moments m where m.id=moment_questions.moment_id));
create policy registrations_private_read on public.registrations for select to authenticated using(user_id=auth.uid() or public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations'));
create policy answers_private_read on public.registration_answers for select to authenticated using(
 public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations') or exists(select 1 from public.registrations r where r.id=registration_answers.registration_id and r.user_id=auth.uid()));
create policy saved_private_read on public.saved_moments for select to authenticated using(user_id=auth.uid());
create policy circle_members_private_read on public.circle_members for select to authenticated using(user_id=auth.uid() or public.irl_permission('manage_circles'));
create policy circles_read on public.circles for select using(public.irl_permission('manage_circles') or exists(select 1 from public.circle_members x where x.circle_id=circles.id and x.user_id=auth.uid()) or (status='active' and exists(select 1 from public.moments m where m.circle_id=circles.id and m.status in ('published','full','completed') and m.published_at is not null)));
create policy media_private_metadata_read on public.media for select to authenticated using(uploaded_by=auth.uid() or (bucket='moment-media' and (public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles'))) or (bucket='avatars' and public.irl_permission('manage_users')));
create policy connections_private_read on public.connections for select to authenticated using(requester_id=auth.uid());
create policy blocks_private_read on public.user_blocks for select to authenticated using(blocker_id=auth.uid());
create policy reports_private_read on public.reports for select to authenticated using(reporter_id=auth.uid() or public.irl_permission('manage_reports'));
create policy notifications_private_read on public.notifications for select to authenticated using(user_id=auth.uid());
create policy payments_private_read on public.payments for select to authenticated using(public.irl_permission('manage_payments') or exists(select 1 from public.registrations r where r.id=payments.registration_id and r.user_id=auth.uid()));
create policy feedback_private_read on public.feedback for select to authenticated using(public.irl_permission('manage_registrations') or exists(select 1 from public.registrations r where r.id=feedback.registration_id and r.user_id=auth.uid()));
create policy audit_private_read on public.admin_activity_log for select to authenticated using(public.irl_permission('view_audit_log'));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('moment-media','moment-media',true,5242880,array['image/jpeg','image/png','image/webp']),
 ('avatars','avatars',false,3145728,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create function public.irl_verified() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users a join public.profiles p on p.id=a.id where a.id=auth.uid() and a.email_confirmed_at is not null and p.status='active')
$$;
revoke all on function public.irl_verified() from public,anon,authenticated;
grant execute on function public.irl_verified() to authenticated;

create policy irl_image_insert on storage.objects for insert to authenticated with check(
 public.irl_verified() and name ~ '^[a-f0-9-]+/[a-f0-9-]+\.(jpg|jpeg|png|webp)$' and split_part(name,'/',1)=auth.uid()::text
 and (bucket_id='avatars' or bucket_id='moment-media' and public.irl_permission('manage_media')));
create policy irl_image_select on storage.objects for select to authenticated using(
 (bucket_id='moment-media' and (split_part(name,'/',1)=auth.uid()::text or public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles')))
 or (bucket_id='avatars' and case when split_part(name,'/',1) ~ '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then public.irl_avatar_allowed(split_part(name,'/',1)::uuid) else false end));
create policy irl_image_delete on storage.objects for delete to authenticated using(
 public.irl_verified() and
 ((bucket_id='moment-media' and public.irl_permission('manage_media')) or (bucket_id='avatars' and (split_part(name,'/',1)=auth.uid()::text or public.irl_permission('manage_users'))))
 and (exists(select 1 from public.media m where m.bucket=bucket_id and m.path=name and m.state='deleting')
  or (split_part(name,'/',1)=auth.uid()::text and not exists(select 1 from public.media m where m.bucket=bucket_id and m.path=name))));
-- No UPDATE policy: replacement uses a new immutable object path.
commit;
