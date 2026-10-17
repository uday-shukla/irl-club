-- Website removal only: retain Circles, Moments and every related record.
-- Apply ONLY this new migration after both existing media-gateway stages.
begin;
do $$
declare t text;
begin
 if current_user<>'postgres' then raise exception 'Use your existing Supabase SQL Editor as postgres.';end if;
 if to_regprocedure('public.irl_action_before_content_deletion(jsonb)')is not null then raise exception 'The previous permanent-deletion update was installed. Stop and inspect before changing it.';end if;
 if to_regprocedure('public.irl_action_before_soft_deletion(jsonb)')is not null or exists(select 1 from information_schema.columns where table_schema='public'and table_name in('circles','moments')and column_name='deleted_at')then raise exception 'Soft deletion is already installed or the schema differs. Do not reapply.';end if;
 if to_regprocedure('public.irl_action_before_reapplication(jsonb)')is null or to_regprocedure('public.irl_bootstrap_before_reapplication(text)')is null or to_regprocedure('public.irl_authorize_media(text,text)')is null then raise exception 'Keep the completed suspension, management, reapplication and media-gateway updates installed.';end if;
 if not exists(select 1 from pg_proc p where p.oid='public.irl_action(jsonb)'::regprocedure and p.prosecdef and pg_get_userbyid(p.proowner)='postgres'and p.proconfig@>array['search_path=""']::text[])or has_function_privilege('anon','public.irl_action(jsonb)','EXECUTE')or not has_function_privilege('authenticated','public.irl_action(jsonb)','EXECUTE')then raise exception 'The inspected hardened action dispatcher is required.';end if;
 foreach t in array array['cities','categories','profiles','platform_owner','user_roles','permission_catalog','admin_permissions','platform_settings','media','circles','moments','moment_locations','moment_images','moment_questions','registrations','registration_answers','saved_moments','circle_members','connections','user_blocks','reports','notifications','payments','feedback','admin_activity_log','circle_member_restrictions','registration_reapplication_history']loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'and c.relname=t and c.relrowsecurity)or not exists(select 1 from pg_policies where schemaname='public'and tablename=t and policyname='irl_active_account_required'and permissive='RESTRICTIVE'and cmd='ALL')then raise exception 'Existing RLS and suspension policy for % must remain installed.',t;end if;
 end loop;
 if not exists(select 1 from pg_policies where schemaname='storage'and tablename='objects'and policyname='irl_gateway_media_reads_required'and permissive='RESTRICTIVE')then raise exception 'The installed media gateway restriction is required.';end if;
 if(select count(*)from pg_trigger where(tgrelid='public.platform_owner'::regclass and tgname='protect_platform_owner'or tgrelid='public.user_roles'::regclass and tgname='protect_owner_role')and tgenabled='O')<>2 then raise exception 'Both Owner protection triggers must remain enabled.';end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.irl_moment_public(uuid)')and p.prosecdef and pg_get_userbyid(p.proowner)='postgres'and p.proconfig@>array['search_path=""']::text[]and md5(regexp_replace(p.prosrc,'[[:space:]]','','g'))='e3c1c2466c5d636a5cf983b6ff360aa2')then raise exception 'The inspected irl_moment_public helper differs. Stop and inspect; no changes applied.';end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.irl_circle_public(uuid)')and p.prosecdef and pg_get_userbyid(p.proowner)='postgres'and p.proconfig@>array['search_path=""']::text[]and md5(regexp_replace(p.prosrc,'[[:space:]]','','g'))='6734c16b1a699e4bb5bcceceadc5f2ae')then raise exception 'The inspected irl_circle_public helper differs. Stop and inspect; no changes applied.';end if;
 if not exists(select 1 from pg_proc p where p.oid=to_regprocedure('public.irl_circle_read(uuid)')and p.prosecdef and pg_get_userbyid(p.proowner)='postgres'and p.proconfig@>array['search_path=""']::text[]and md5(regexp_replace(p.prosrc,'[[:space:]]','','g'))='631abd28fa8dc2a68b5a654256b2f2e5')then raise exception 'The inspected irl_circle_read helper differs. Stop and inspect; no changes applied.';end if;
 if exists(select 1 from public.permission_catalog where id in('delete_circles','delete_moments'))then raise exception 'Deletion permissions already exist. Stop and inspect.';end if;
end $$;

-- Independent opt-in permissions. No existing admin receives these grants.
insert into public.permission_catalog(id,label)values
 ('delete_circles','Delete Circles from the website (keep database data)'),
 ('delete_moments','Delete Moments from the website (keep database data)');
alter table public.circles
 add column deleted_at timestamptz,
 add column deleted_by uuid references public.profiles(id)on delete restrict,
 add column deletion_reason text,
 add constraint circle_deletion_details check((deleted_at is null and deleted_by is null and deletion_reason is null)or(deleted_at is not null and deleted_by is not null and deletion_reason is not null and length(trim(deletion_reason))between 10 and 2000));
alter table public.moments
 add column deleted_at timestamptz,
 add column deleted_by uuid references public.profiles(id)on delete restrict,
 add column deletion_reason text,
 add constraint moment_deletion_details check((deleted_at is null and deleted_by is null and deletion_reason is null)or(deleted_at is not null and deleted_by is not null and deletion_reason is not null and length(trim(deletion_reason))between 10 and 2000));

-- Public helpers stop discovery, media and peer access to removed content.
create or replace function public.irl_moment_public(p_id uuid)returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.moments where id=p_id and deleted_at is null and published_at is not null and status in('published','full','completed'))
$$;
create or replace function public.irl_circle_public(p_id uuid)returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select feature_flags->>'circles'='true'from public.platform_settings where singleton),false)and exists(select 1 from public.circles c where c.id=p_id and c.deleted_at is null and c.status='active'and exists(select 1 from public.moments m where m.circle_id=c.id and public.irl_moment_public(m.id)))
$$;
create or replace function public.irl_circle_read(p_id uuid)returns boolean language sql stable security definer set search_path='' as $$
 select public.irl_permission('manage_circles')or exists(select 1 from public.circles c where c.id=p_id and c.deleted_at is null and(public.irl_circle_public(p_id)or exists(select 1 from public.circle_members where circle_id=p_id and user_id=auth.uid())))
$$;
revoke all on function public.irl_moment_public(uuid),public.irl_circle_public(uuid),public.irl_circle_read(uuid)from public;

-- Keep existing authorized historical reads. Ordinary/API discovery is hidden.
create policy irl_removed_content_hidden on public.moments as restrictive for select to anon,authenticated
 using(deleted_at is null or public.irl_moment_host());
create policy irl_removed_content_hidden on public.circles as restrictive for select to anon,authenticated
 using(deleted_at is null or public.irl_permission('manage_circles'));

-- The existing receipt trigger otherwise rewrites snapshots on ANY Moment
-- update. Skip only deletion-marker changes so every old snapshot stays exact.
do $$
declare definition text;body text;updated_body text;actual_tokens jsonb;expected_tokens jsonb:=$receipt_expected$["begin","if","public",".","irl_moment_public","(","new",".","id",")","then","update","public",".","registrations","set","moment_snapshot","=","public",".","irl_public_receipt","(","new",".","id",")","where","moment_id","=","new",".","id",";","else","update","public",".","registrations","set","moment_snapshot","=","moment_snapshot","||","jsonb_build_object","(","'status'",",","case","when","new",".","status","=","'cancelled'","then","'cancelled'","else","'unavailable'","end",")","where","moment_id","=","new",".","id",";","end","if",";","if","new",".","status","not","in","(","'published'",",","'full'",",","'completed'",")","then","delete","from","public",".","connections","where","moment_id","=","new",".","id",";","end","if",";","return","new",";","end"]$receipt_expected$::jsonb;
begin
 select p.prosrc into body from pg_catalog.pg_proc p join pg_catalog.pg_language l on l.oid=p.prolang
  where p.oid='public.irl_refresh_receipts()'::regprocedure and p.prorettype='trigger'::regtype and l.lanname='plpgsql'
  and p.prosecdef and pg_catalog.pg_get_userbyid(p.proowner)='postgres'and p.proconfig@>array['search_path=""']::text[];
 -- Compare complete lexical tokens. Whitespace between tokens may vary;
 -- quoted strings, operator boundaries and every original statement must match.
 select jsonb_agg(r.parts[1]order by r.ordinality)into actual_tokens from pg_catalog.regexp_matches(body,$receipt_tokens$('(?:[^']|'')*'|"(?:[^"]|"")*"|[[:alnum:]_$]+|[~!@#%^&*+=|<>:/?-]+|[^[:space:]])$receipt_tokens$,'g')with ordinality r(parts,ordinality);
 if body is null or actual_tokens is distinct from expected_tokens then
  raise exception 'The existing receipt refresh logic differs. Stop and inspect; no changes applied.';
 end if;
 definition:=pg_catalog.pg_get_functiondef('public.irl_refresh_receipts()'::regprocedure);
 if(length(definition)-length(replace(definition,body,'')))/length(body)<>1 then raise exception 'The receipt body could not be located uniquely. No changes applied.';end if;
 updated_body:=pg_catalog.regexp_replace(body,'^([[:space:]]*begin[[:space:]]+)',E'\\1if new.deleted_at is distinct from old.deleted_at and (to_jsonb(new)-array[\'deleted_at\',\'deleted_by\',\'deletion_reason\']) is not distinct from (to_jsonb(old)-array[\'deleted_at\',\'deleted_by\',\'deletion_reason\']) then return new;end if;\n ');
 if updated_body=body then raise exception 'The receipt guard could not be inserted. No changes applied.';end if;
 execute replace(definition,body,updated_body);
end $$;
revoke all on function public.irl_refresh_receipts()from public,anon,authenticated;

-- Private action chain remains unchanged for every unrelated operation.
alter function public.irl_action(jsonb)rename to irl_action_before_soft_deletion;
revoke all on function public.irl_action_before_soft_deletion(jsonb)from public,anon,authenticated;
create function public.irl_action(p_action jsonb)returns jsonb language plpgsql security definer set search_path='' as $$
declare t text:=p_action->>'type';u uuid;content_id uuid;cid uuid;reason text;c public.circles;m public.moments;target uuid;ids uuid[];
begin
 if t in('circle-delete','moment-delete','circle-restore','moment-restore')then
  u:=public.irl_require_member();
  if t in('circle-restore','moment-restore')then
   if not public.irl_is_owner()then raise exception 'Only the Owner can restore deleted content.';end if;
  else
   perform public.irl_require_permission(case when t='circle-delete'then'manage_circles'else'manage_moments'end);
   perform public.irl_require_permission(case when t='circle-delete'then'delete_circles'else'delete_moments'end);
  end if;
  if jsonb_typeof(p_action)<>'object'or octet_length(p_action::text)>65536 then raise exception 'Send a valid action below 64 KB.';end if;
  reason:=trim(coalesce(p_action->>'reason',''));
  if jsonb_typeof(p_action->'reason')is distinct from'string'or length(reason)not between 10 and 2000 then raise exception 'Record a reason of ten to two thousand characters.';end if;
  if jsonb_typeof(p_action->'expectedName')is distinct from'string'then raise exception 'Confirm the exact record name before deleting.';end if;
  if t in('circle-delete','circle-restore')then
   content_id:=(p_action->>'circleId')::uuid;select * into c from public.circles where circles.id=content_id for update;
   if not found then raise exception 'Circle not found.';end if;
   if c.name is distinct from(p_action->>'expectedName')then raise exception 'This Circle changed. Reload before deleting it.';end if;
   if t='circle-delete'then
    if c.deleted_at is not null then return jsonb_build_object('ok',true,'entityId',content_id);end if;
    update public.circles set deleted_at=clock_timestamp(),deleted_by=u,deletion_reason=reason where circles.id=content_id;
    perform public.irl_log('circle_deleted_from_website','circle',content_id::text,jsonb_build_object('name',c.name,'status',c.status,'reason',reason,'membersRetained',(select count(*)from public.circle_members where circle_id=content_id),'momentsRetained',(select count(*)from public.moments where circle_id=content_id)));
   else
    if c.deleted_at is null then raise exception 'This Circle is not deleted.';end if;
    update public.circles set deleted_at=null,deleted_by=null,deletion_reason=null where circles.id=content_id;
    perform public.irl_log('circle_restored_to_website','circle',content_id::text,jsonb_build_object('name',c.name,'status',c.status,'reason',reason,'deletedAt',c.deleted_at,'deletedBy',c.deleted_by,'deletionReason',c.deletion_reason));
   end if;
  else
   content_id:=(p_action->>'momentId')::uuid;select * into m from public.moments where moments.id=content_id for update;
   if not found then raise exception 'Moment not found.';end if;
   if m.title is distinct from(p_action->>'expectedName')then raise exception 'This Moment changed. Reload before deleting it.';end if;
   if t='moment-delete'then
    if m.status<>'draft'or m.published_at is not null then perform public.irl_require_permission('publish_moments');end if;
    if m.deleted_at is not null then return jsonb_build_object('ok',true,'entityId',content_id);end if;
    update public.moments set deleted_at=clock_timestamp(),deleted_by=u,deletion_reason=reason where moments.id=content_id;
    perform public.irl_log('moment_deleted_from_website','moment',content_id::text,jsonb_build_object('title',m.title,'slug',m.slug,'status',m.status,'reason',reason,'registrationsRetained',(select count(*)from public.registrations where moment_id=content_id)));
   else
    if m.deleted_at is null then raise exception 'This Moment is not deleted.';end if;
    update public.moments set deleted_at=null,deleted_by=null,deletion_reason=null where moments.id=content_id;
    perform public.irl_log('moment_restored_to_website','moment',content_id::text,jsonb_build_object('title',m.title,'status',m.status,'reason',reason,'deletedAt',m.deleted_at,'deletedBy',m.deleted_by,'deletionReason',m.deletion_reason));
   end if;
  end if;
  return jsonb_build_object('ok',true,'entityId',content_id);
 end if;

 -- Serialize normal content actions with removal. Existing validation and
 -- authorization still run in the preserved dispatcher. No history is erased.
 if t in('join','cancel','connection','feedback','moment-status','duplicate-moment','save-moment','registration-decision','registration-allow-reapplication','circle','save-circle','circle-member-remove','circle-member-restrict','circle-member-restore','save')then
  perform public.irl_require_member();
  if jsonb_typeof(p_action)<>'object'or octet_length(p_action::text)>65536 then raise exception 'Send a valid action below 64 KB.';end if;
  if t='save-moment'then
   content_id:=nullif(p_action->'moment'->>'id','')::uuid;cid:=nullif(p_action->'moment'->>'circle_id','')::uuid;
  elsif t in('registration-decision','registration-allow-reapplication')then
   select moment_id into content_id from public.registrations where id=(p_action->>'registrationId')::uuid;
  elsif t in('join','cancel','connection','feedback','moment-status','duplicate-moment')then content_id:=(p_action->>'momentId')::uuid;
  elsif t='save-circle'then cid:=nullif(p_action->'circle'->>'id','')::uuid;
  elsif t in('circle','circle-member-remove','circle-member-restrict','circle-member-restore')then cid:=(p_action->>'circleId')::uuid;
  end if;
  if content_id is not null then
   select * into m from public.moments where moments.id=content_id for update;
   if found and m.deleted_at is not null then raise exception 'This Moment was removed from the website. Contact the Owner.';end if;
  end if;
  if cid is not null then
   select * into c from public.circles where circles.id=cid for update;
   if found and c.deleted_at is not null and not coalesce(t='save-moment'and m.id=content_id and m.circle_id=cid,false)then raise exception 'This Circle was removed from the website. Contact the Owner.';end if;
  end if;
  if t='save'and coalesce((p_action->>'saved')::boolean,false)then
   if jsonb_typeof(p_action->'ids')is distinct from'array'or jsonb_array_length(p_action->'ids')>100 then raise exception 'Choose up to one hundred Moments.';end if;
   select array_agg(value::uuid order by value::uuid)into ids from jsonb_array_elements_text(p_action->'ids');
   foreach target in array coalesce(ids,array[]::uuid[])loop
    select * into m from public.moments where moments.id=target for update;
    if found and m.deleted_at is not null then raise exception 'This Moment was removed from the website. Contact the Owner.';end if;
   end loop;
  end if;
 end if;
 return public.irl_action_before_soft_deletion(p_action);
end $$;
revoke all on function public.irl_action(jsonb)from public,anon,authenticated;
grant execute on function public.irl_action(jsonb)to authenticated;

-- Exclude removed Moments before the existing 500-item bound. Keep the
-- original explicit projection and every suspension/management wrapper.
do $$
declare definition text;old_filter text:='where (m.city_id=city and public.irl_moment_public(m.id)) or public.irl_moment_host()';
begin
 definition:=pg_get_functiondef('public.irl_bootstrap_before_suspension(text)'::regprocedure);
 if(length(definition)-length(replace(definition,old_filter,'')))/length(old_filter)<>1 then raise exception 'The original explicit loader differs. Stop and inspect; no changes applied.';end if;
 execute replace(definition,old_filter,'where m.deleted_at is null and ((m.city_id=city and public.irl_moment_public(m.id)) or public.irl_moment_host())');
end $$;
revoke all on function public.irl_bootstrap_before_suspension(text)from public,anon,authenticated;

-- Normal website lists omit removed content even for staff; raw historical
-- facts remain under their existing permissions. The Owner uses the recovery RPC.
alter function public.irl_bootstrap(text)rename to irl_bootstrap_before_soft_deletion;
revoke all on function public.irl_bootstrap_before_soft_deletion(text)from public,anon,authenticated;
create function public.irl_bootstrap(p_city_id text default null)returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;items jsonb;
begin
 result:=public.irl_bootstrap_before_soft_deletion(p_city_id);
 select coalesce(jsonb_agg(x.payload order by x.ordinality),'[]'::jsonb)into items from jsonb_array_elements(coalesce(result->'moments','[]'::jsonb))with ordinality x(payload,ordinality)join public.moments m on m.id::text=x.payload->>'id'where m.deleted_at is null;
 result:=jsonb_set(result,'{moments}',items);
 select coalesce(jsonb_agg(x.payload order by x.ordinality),'[]'::jsonb)into items from jsonb_array_elements(coalesce(result->'circles','[]'::jsonb))with ordinality x(payload,ordinality)join public.circles c on c.id::text=x.payload->>'id'where c.deleted_at is null;
 result:=jsonb_set(result,'{circles}',items);
 select coalesce(jsonb_agg(x.payload order by x.ordinality),'[]'::jsonb)into items from jsonb_array_elements(coalesce(result->'registrations','[]'::jsonb))with ordinality x(payload,ordinality)join public.moments m on m.id::text=x.payload->>'moment_id'where m.deleted_at is null;
 result:=jsonb_set(result,'{registrations}',items);
 select coalesce(jsonb_agg(x.payload order by x.ordinality),'[]'::jsonb)into items from jsonb_array_elements(coalesce(result->'saved','[]'::jsonb))with ordinality x(payload,ordinality)join public.moments m on m.id::text=x.payload#>>'{}'where m.deleted_at is null;
 result:=jsonb_set(result,'{saved}',items);
 select coalesce(jsonb_agg(x.payload order by x.ordinality),'[]'::jsonb)into items from jsonb_array_elements(coalesce(result->'circleMemberships','[]'::jsonb))with ordinality x(payload,ordinality)join public.circles c on c.id::text=x.payload#>>'{}'where c.deleted_at is null;
 return jsonb_set(result,'{circleMemberships}',items);
end $$;
revoke all on function public.irl_bootstrap(text)from public,anon,authenticated;
grant execute on function public.irl_bootstrap(text)to anon,authenticated;

-- No private answers, locations or participant emails in the recovery list.
create function public.irl_removed_content(p_kind text)returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.irl_require_member();
 if not public.irl_is_owner()then raise exception 'Only the Owner can view deleted content.';end if;
 if p_kind='Circle'then
  return coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'status',c.status,'deletedAt',c.deleted_at,'deletedBy',c.deleted_by,'reason',c.deletion_reason,'memberCount',(select count(*)from public.circle_members where circle_id=c.id),'momentCount',(select count(*)from public.moments where circle_id=c.id))order by c.deleted_at desc)from public.circles c where c.deleted_at is not null),'[]'::jsonb);
 elsif p_kind='Moment'then
  return coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',m.title,'status',m.status,'deletedAt',m.deleted_at,'deletedBy',m.deleted_by,'reason',m.deletion_reason,'registrationCount',(select count(*)from public.registrations where moment_id=m.id))order by m.deleted_at desc)from public.moments m where m.deleted_at is not null),'[]'::jsonb);
 end if;
 raise exception 'Choose Circle or Moment.';
end $$;
revoke all on function public.irl_removed_content(text)from public,anon,authenticated;
grant execute on function public.irl_removed_content(text)to authenticated;
notify pgrst,'reload schema';
commit;
