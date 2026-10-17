-- Apply ONLY after the new gateway passes its live positive/negative controls
-- and the matching frontend is installed. Existing cached URLs need separate
-- invalidation verification; this origin policy does not purge the CDN.
begin;
do $$
declare t text;
begin
 if current_user <> 'postgres' then raise exception 'Use your existing project SQL Editor as postgres.'; end if;
 if pg_catalog.to_regprocedure('public.irl_authorize_media(text,text)') is null
  or pg_catalog.to_regprocedure('storage.allow_any_operation(text[])') is null then
  raise exception 'Install and test the media gateway first. No changes applied.';
 end if;
 if not pg_catalog.has_function_privilege('anon','storage.allow_any_operation(text[])','EXECUTE')
  or not pg_catalog.has_function_privilege('authenticated','storage.allow_any_operation(text[])','EXECUTE') then
  raise exception 'The existing Storage operation helper must be executable by client roles.';
 end if;
 if not exists(select 1 from pg_catalog.pg_proc p where p.oid='public.irl_authorize_media(text,text)'::regprocedure
  and p.prorettype='boolean'::regtype and p.prosecdef and p.proconfig @> array['search_path=""']::text[]
  and pg_catalog.pg_get_userbyid(p.proowner)='postgres') then
  raise exception 'The inspected Boolean gateway authorizer is required. No changes applied.';
 end if;
 foreach t in array array['cities','categories','profiles','platform_owner','user_roles','permission_catalog','admin_permissions','platform_settings','media','circles','moments','moment_locations','moment_images','moment_questions','registrations','registration_answers','saved_moments','circle_members','connections','user_blocks','reports','notifications','payments','feedback','admin_activity_log','circle_member_restrictions','registration_reapplication_history'] loop
  if not exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
   where n.nspname='public' and c.relname=t and c.relrowsecurity)
   or not exists(select 1 from pg_catalog.pg_policies p where p.schemaname='public' and p.tablename=t
    and p.policyname='irl_active_account_required' and p.permissive='RESTRICTIVE') then
   raise exception 'Expected existing RLS and suspension policy on % is required. No changes applied.',t;
  end if;
 end loop;
 if (select count(*) from storage.buckets where id in ('avatars','moment-media') and not public)<>2
  or not exists(select 1 from pg_catalog.pg_class where oid='storage.objects'::regclass and relrowsecurity) then
  raise exception 'Both existing private buckets and Storage RLS are required. No changes applied.';
 end if;
 if exists(select 1 from pg_catalog.pg_policies where schemaname='storage'
  and tablename='objects' and policyname='irl_gateway_media_reads_required') then
  raise exception 'The gateway Storage policy is already installed. Do not reapply this migration.';
 end if;
 if (select count(*) from pg_catalog.pg_policies where schemaname='storage' and tablename='objects'
  and policyname in ('irl_image_insert','irl_image_select','irl_image_delete','admin_management_avatar_read','irl_active_account_storage_required'))<>5 then
  raise exception 'Expected existing Storage policies are required. No changes applied.';
 end if;
 if exists(select 1 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects'
  and permissive='PERMISSIVE' and cmd in ('UPDATE','ALL') and roles && array['anon','authenticated','public']::name[]) then
  raise exception 'An additional client Storage write policy requires inspection. No changes applied.';
 end if;
end $$;

-- Restrictive AND preserves all existing permission and suspension decisions.
-- Missing/unknown operations fail closed. Read/sign/render/S3-get routes are
-- deliberately excluded for client roles; no upload/delete/list policy is widened.
-- Previously issued signed URLs are bearer capabilities and need separate
-- expiration/cache-invalidation handling. This policy cannot recall cached bytes.
create policy irl_gateway_media_reads_required on storage.objects as restrictive
for select to anon,authenticated using (
 bucket_id not in ('moment-media','avatars') or
 storage.allow_any_operation(array[
  'storage.object.upload','storage.object.list','storage.object.list_v2',
  'storage.object.delete','storage.object.delete_many'
 ]::text[])
);
comment on policy irl_gateway_media_reads_required on storage.objects is
 'IRL media gateway v1: client SELECT only for existing upload/list/delete transport; direct byte reads/signing require the gateway.';
commit;
