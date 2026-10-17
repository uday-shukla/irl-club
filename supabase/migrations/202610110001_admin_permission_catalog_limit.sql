-- IRL Club: remove the stale 15-permission assignment limit.
-- Apply to the EXISTING project after Problems 1, 2 and 3.
-- This patches one exact condition in the existing private action dispatcher.
-- No account, role, grant, table, policy, trigger or previous migration is changed.
begin;

do $permission_limit$
declare
 target oid := to_regprocedure('public.irl_action_internal(jsonb)');
 definition text; original_source text; original_metadata jsonb;
 old_guard constant text := $old$if jsonb_typeof(coalesce(p_action->'permissions','[]'))<>'array' or jsonb_array_length(coalesce(p_action->'permissions','[]'))>15 then raise exception 'Choose valid permissions.'; end if;$old$;
 new_guard constant text := $new$if jsonb_typeof(coalesce(p_action->'permissions','[]'))<>'array' or jsonb_array_length(coalesce(p_action->'permissions','[]'))>(select count(*) from public.permission_catalog) then raise exception 'Choose valid permissions.'; end if;$new$;
 owner_guard constant text := $owner$if not public.irl_is_owner() then raise exception 'Only the owner can assign administrators and permissions.'; end if;$owner$;
 owner_target_guard constant text := $target$if exists(select 1 from public.platform_owner where user_id=target) then raise exception 'The owner role cannot be changed.'; end if;$target$;
 known_permission_guard constant text := $known$if not exists(select 1 from public.permission_catalog where permission_catalog.id=perm) then raise exception 'Unknown permission: %',perm; end if;$known$;
 old_count integer; new_count integer;
 expected_tables constant text[] := array['cities','categories','profiles','platform_owner',
  'user_roles','permission_catalog','admin_permissions','platform_settings','media','circles',
  'moments','moment_locations','moment_images','moment_questions','registrations',
  'registration_answers','saved_moments','circle_members','connections','user_blocks',
  'reports','notifications','payments','feedback','admin_activity_log',
  'circle_member_restrictions','registration_reapplication_history'];
begin
 if current_user<>'postgres' then
  raise exception 'Use postgres in the existing Supabase SQL Editor. No changes were applied.';
 end if;
 if target is null or to_regprocedure('public.irl_admin_circle(uuid)') is null
  or to_regprocedure('public.irl_registration_history(uuid)') is null
  or to_regprocedure('public.irl_account_access()') is null then
  raise exception 'The completed IRL Club maintenance functions are required. Stop; do not reapply old migrations.';
 end if;
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname=any(expected_tables) and c.relkind='r' and c.relrowsecurity)<>27
  or (select count(*) from pg_policies where schemaname='public' and tablename=any(expected_tables)
   and policyname='irl_active_account_required' and permissive='RESTRICTIVE'
   and cmd='ALL' and 'authenticated'=any(roles))<>27 then
  raise exception 'Existing business-table RLS and suspension policies must be intact. No changes were applied.';
 end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.platform_owner'::regclass
  and tgname='protect_platform_owner' and not tgisinternal and tgenabled in ('O','A'))
  or not exists(select 1 from pg_trigger where tgrelid='public.user_roles'::regclass
   and tgname='protect_owner_role' and not tgisinternal and tgenabled in ('O','A')) then
  raise exception 'Existing Owner protection triggers must be enabled. No changes were applied.';
 end if;
 if has_function_privilege('anon',target,'EXECUTE') or has_function_privilege('authenticated',target,'EXECUTE')
  or not exists(select 1 from pg_proc p where p.oid=target and p.prosecdef
   and p.prorettype='jsonb'::regtype and p.prokind='f'
   and p.proconfig @> array['search_path=""']::text[]
   and p.proowner not in ('anon'::regrole,'authenticated'::regrole)) then
  raise exception 'The existing dispatcher must remain private and hardened. No changes were applied.';
 end if;
 if not exists(select 1 from public.permission_catalog where id='view_connections')
  or not exists(select 1 from public.permission_catalog where id='manage_connections') then
  raise exception 'The installed management permission catalog is required. No changes were applied.';
 end if;

 select prosrc,to_jsonb(p)-'prosrc' into original_source,original_metadata
  from pg_proc p where p.oid=target;
 if position(owner_guard in original_source)=0 or position(owner_target_guard in original_source)=0
  or position(known_permission_guard in original_source)=0 then
  raise exception 'The existing permission-assignment guards differ from the inspected code. Stop and inspect; no function was replaced.';
 end if;
 old_count := (length(original_source)-length(replace(original_source,old_guard,'')))/length(old_guard);
 new_count := (length(original_source)-length(replace(original_source,new_guard,'')))/length(new_guard);
 if old_count=0 and new_count=1 then
  raise notice 'Permission-catalog limit fix is already installed; no changes were made.';
  return;
 end if;
 if old_count<>1 or new_count<>0 then
  raise exception 'Expected exactly one original permission-limit check. Stop and inspect; no function was replaced.';
 end if;
 definition := pg_get_functiondef(target);
 execute replace(definition,old_guard,new_guard);
 if (select prosrc from pg_proc where oid=target)<>replace(original_source,old_guard,new_guard)
  or (select to_jsonb(p)-'prosrc' from pg_proc p where p.oid=target) is distinct from original_metadata then
  raise exception 'Function preservation check failed. The migration is rolled back; no fix was committed.';
 end if;
end;
$permission_limit$;

notify pgrst,'reload schema';
commit;
