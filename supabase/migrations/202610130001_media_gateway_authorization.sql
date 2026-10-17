-- Adds the media gateway's Boolean authorization RPC only.
-- Does not change tables, rows, roles, buckets or existing Storage policies.
begin;
do $$
begin
 if current_user <> 'postgres' then
  raise exception 'Run this migration as postgres in your existing Supabase SQL Editor.';
 end if;
 if pg_catalog.to_regprocedure('public.irl_authorize_media(text,text)') is not null then
  raise exception 'The media authorization RPC is already installed. Do not reapply this migration.';
 end if;
 if pg_catalog.to_regprocedure('public.irl_media_read(text,text)') is null
  or pg_catalog.to_regprocedure('public.irl_management_avatar_allowed(text)') is null
  or pg_catalog.to_regprocedure('public.irl_account_active()') is null then
  raise exception 'Existing media, administrator-avatar and suspension helpers are required. No changes applied.';
 end if;
 if not exists(select 1 from pg_catalog.pg_policies where schemaname='storage'
  and tablename='objects' and policyname='irl_active_account_storage_required'
  and permissive='RESTRICTIVE' and cmd='ALL') then
  raise exception 'Existing Storage suspension policy is required. No changes applied.';
 end if;
 if (select count(*) from storage.buckets where id in ('moment-media','avatars') and not public) <> 2 then
  raise exception 'Both existing IRL media buckets must remain private. No changes applied.';
 end if;
end $$;

create function public.irl_authorize_media(p_bucket text,p_path text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if p_bucket is null or p_bucket not in ('moment-media','avatars') or p_path is null
  or pg_catalog.length(p_path) > 255
  or p_path !~ '^[a-f0-9-]+/[a-f0-9-]+\.(jpg|jpeg|png|webp)$' then return false; end if;
 -- An identified suspended account never falls back to anonymous access.
 if auth.uid() is not null and not public.irl_account_active() then return false; end if;
 -- Reuse both existing permissive SELECT decisions, including Circle/connection
 -- administrator avatar visibility. No new member/profile permission is granted.
 if coalesce(public.irl_media_read(p_bucket,p_path),false) then return true; end if;
 if p_bucket='avatars' and auth.uid() is not null then
  return coalesce(public.irl_management_avatar_allowed(p_path),false);
 end if;
 return false;
end $$;
revoke all on function public.irl_authorize_media(text,text) from public,anon,authenticated;
grant execute on function public.irl_authorize_media(text,text) to anon,authenticated;
comment on function public.irl_authorize_media(text,text) is
 'IRL media gateway v1: current account status plus preserved media/admin-avatar authorization; no byte or URL projection.';
commit;
