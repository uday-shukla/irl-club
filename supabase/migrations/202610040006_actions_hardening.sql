-- Apply after 005, then deploy the matching frontend.
begin;
create or replace function public.irl_action(p_action jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare
 u uuid:=public.irl_require_member(); t text:=p_action->>'type'; id uuid; target uuid; m public.moments; r public.registrations;
 v jsonb; question_row public.moment_questions; answer jsonb; answers jsonb; key text; n integer; decision text; state text;
 item jsonb; p public.profiles; a public.media; eid uuid; was_new boolean; email text; perm text; image_id uuid;
begin
 if p_action is null or jsonb_typeof(p_action)<>'object' then raise exception 'Send a valid action.'; end if;
 if octet_length(p_action::text)>65536 then raise exception 'Keep this change below 64 KB. Shorten the descriptions, lists, or answers.'; end if;
 case t
 when 'profile' then
  v:=p_action->'profile';
  if jsonb_typeof(v->'interests') is distinct from 'array' or jsonb_array_length(v->'interests')>15 or exists(select 1 from jsonb_array_elements_text(v->'interests') x where not exists(select 1 from public.categories c where c.id=x and c.active)) then raise exception 'Choose up to fifteen active interests.'; end if;
  if length(trim(coalesce(v->>'name',''))) not between 2 and 60 then raise exception 'Add a name with at least two characters.'; end if;
  if coalesce(v->>'dob','')<>'' and (v->>'dob' !~ '^\d{4}-\d{2}-\d{2}$' or to_char((v->>'dob')::date,'YYYY-MM-DD')<>v->>'dob') then raise exception 'Enter a valid date of birth.'; end if;
  if nullif(v->>'dob','')::date>current_date or nullif(v->>'dob','')::date<current_date-interval '120 years' then raise exception 'Enter a valid date of birth.'; end if;
  if nullif(v->>'cityId','') is not null and not exists(select 1 from public.cities where cities.id=v->>'cityId' and active) then raise exception 'Choose an active city.'; end if;
  if coalesce(v->>'avatarPath','')<>'' then select * into a from public.media where path=v->>'avatarPath' and bucket='avatars' and uploaded_by=u for share; if not found or a.state<>'ready' then raise exception 'Choose your own uploaded avatar.'; end if; end if;
  update public.profiles set display_name=trim(v->>'name'),birth_date=nullif(v->>'dob','')::date,bio=coalesce(v->>'bio',''),approximate_area=trim(coalesce(v->>'area','')),interests=coalesce(array(select distinct jsonb_array_elements_text(v->'interests')),'{}'),city_id=coalesce(nullif(v->>'cityId',''),city_id),avatar_path=nullif(v->>'avatarPath',''),allow_connections=coalesce((v->>'allowConnections')::boolean,false),updated_at=now() where profiles.id=u;
  if not coalesce((v->>'allowConnections')::boolean,false) then delete from public.connections where requester_id=u or recipient_id=u; end if;
 when 'save' then
  if jsonb_typeof(p_action->'ids') is distinct from 'array' or jsonb_array_length(p_action->'ids')>100 then raise exception 'Choose up to one hundred Moments.'; end if;
  for key in select jsonb_array_elements_text(p_action->'ids') loop
   id:=key::uuid;
   if (p_action->>'saved')::boolean then
    if not exists(select 1 from public.moments where moments.id=id and public.irl_moment_public(id)) then raise exception 'This Moment is not available to save.'; end if;
    insert into public.saved_moments(user_id,moment_id) values(u,id) on conflict do nothing;
   else delete from public.saved_moments where user_id=u and moment_id=id; end if;
  end loop;
 when 'circle' then
  id:=(p_action->>'circleId')::uuid;
  if (p_action->>'joined')::boolean then
   if not coalesce((select (feature_flags->>'circles')::boolean from public.platform_settings where singleton),false) then raise exception 'Circles are currently closed.'; end if;
   if not exists(select 1 from public.circles where circles.id=id and public.irl_circle_public(id)) then raise exception 'This Circle is no longer open.'; end if;
   insert into public.circle_members(user_id,circle_id) values(u,id) on conflict do nothing;
  else delete from public.circle_members where user_id=u and circle_id=id; end if;
 when 'join' then
  id:=(p_action->>'momentId')::uuid;
  select * into m from public.moments where moments.id=id for update;
  if not found or m.status not in ('published','full') or m.starts_at<=now() then raise exception 'Registration for this Moment is closed.'; end if;
  if (p_action->>'accepted') is distinct from 'true' then raise exception 'Agree to the Club code before joining.'; end if;
  if not exists(select 1 from public.profiles where profiles.id=u and length(trim(display_name))>=2) then raise exception 'Complete your profile before joining.'; end if;
  if not public.irl_eligible(u,id) then raise exception 'Your date of birth does not meet this Moment’s age requirements. Check your private profile.'; end if;
  if m.payment_required or m.price_minor>0 then raise exception 'Paid registration is not available during the free pilot.'; end if;
  if exists(select 1 from public.registrations where user_id=u and moment_id=id and status not in ('cancelled','declined')) then raise exception 'You already have a registration for this Moment.'; end if;
  if exists(select 1 from public.registrations where user_id=u and moment_id=id and status='declined') then raise exception 'This request was declined. Contact the host before applying again.'; end if;
  answers:=coalesce(p_action->'answers','{}');
  if jsonb_typeof(answers)<>'object' then raise exception 'Send valid registration answers.'; end if;
  for key in select jsonb_object_keys(answers) loop
   if not exists(select 1 from public.moment_questions where moment_id=id and moment_questions.id::text=key) then raise exception 'The questions changed. Reopen registration and try again.'; end if;
  end loop;
  for question_row in select * from public.moment_questions where moment_id=id order by position loop
   answer:=answers->question_row.id::text;
   if answer is null or answer='null'::jsonb or answer='""'::jsonb or answer='[]'::jsonb then
    if question_row.required then raise exception 'Answer the required question: %',question_row.label; end if;
    continue;
   end if;
   if question_row.kind in ('short_text','long_text') and (jsonb_typeof(answer)<>'string' or length(trim(answer#>>'{}'))<1 or length(answer#>>'{}')>(case when question_row.kind='short_text' then 300 else 2000 end)) then raise exception 'Enter a valid answer for: %',question_row.label; end if;
   if question_row.kind='yes_no' and jsonb_typeof(answer)<>'boolean' then raise exception 'Choose yes or no for: %',question_row.label; end if;
   if question_row.kind='single_choice' and (jsonb_typeof(answer)<>'string' or not (answer#>>'{}'=any(question_row.options))) then raise exception 'Choose an available option for: %',question_row.label; end if;
   if question_row.kind='multiple_choice' then
    if jsonb_typeof(answer)<>'array' then raise exception 'Choose available options for: %',question_row.label; end if;
    if exists(select 1 from jsonb_array_elements(answer) x where jsonb_typeof(x)<>'string') or exists(select 1 from jsonb_array_elements_text(answer) x where not (x=any(question_row.options))) or jsonb_array_length(answer)>cardinality(question_row.options) or (select count(distinct x) from jsonb_array_elements_text(answer) x)<>jsonb_array_length(answer) then raise exception 'Choose available options for: %',question_row.label; end if;
   end if;
  end loop;
  select count(*) into n from public.registrations where moment_id=id and status in ('confirmed','attended');
  if (m.registration_closed or n>=m.capacity) and not m.waitlist_enabled then raise exception 'The guest list is full and the waitlist is closed.'; end if;
  if m.registration_mode='request' then state:='pending';
  elsif n<m.capacity and not m.registration_closed then state:='confirmed';
  elsif m.waitlist_enabled then state:='waitlisted';
  else raise exception 'The guest list is full and the waitlist is closed.'; end if;
  insert into public.registrations(moment_id,user_id,status,approved_at,terms_accepted_at) values(id,u,state,case when m.registration_mode='instant' then now() else null end,now())
  on conflict(moment_id,user_id) do update set status=excluded.status,approved_at=excluded.approved_at,registered_at=now(),updated_at=now(),attended_at=null,cancellation_reason='',terms_accepted_at=now() returning * into r;
  delete from public.registration_answers where registration_id=r.id;
  insert into public.registration_answers(registration_id,question_id,question_key,question_label,question_kind,answer)
   select r.id,q.id,q.id,q.label,q.kind,answers->q.id::text from public.moment_questions q where q.moment_id=id and answers ? q.id::text;
  perform public.irl_sync_capacity(id);
  perform public.irl_notify(u,'moment_joined',case when state='pending' then 'Your request is with the host.' when state='waitlisted' then 'You’re on the waitlist.' else 'Your Moment is confirmed.' end,m.title,'/moments/'||m.slug);
  return jsonb_build_object('ok',true,'registration',to_jsonb(r));
 when 'cancel-plan' then
  id:=(p_action->>'momentId')::uuid;
  select * into m from public.moments where moments.id=id for update;
  select * into r from public.registrations where moment_id=id and user_id=u for update;
  if not found or r.status not in ('pending','confirmed','waitlisted') then raise exception 'This registration cannot be cancelled.'; end if;
  if m.starts_at-make_interval(hours=>m.cancellation_cutoff_hours)<=now() then raise exception 'The cancellation window has closed. Contact your host.'; end if;
  update public.registrations set status='cancelled',updated_at=now(),cancellation_reason='Cancelled by member' where registrations.id=r.id;
  perform public.irl_promote_waitlist(id);
  perform public.irl_notify(u,'registration_cancelled','Your registration is cancelled.',coalesce(r.moment_snapshot->>'title','Your previous Moment'));
 when 'registration-decision' then
  decision:=p_action->>'decision';
  if decision in ('approve','decline','waitlist') then perform public.irl_require_permission('approve_registrations'); else perform public.irl_require_permission('manage_registrations'); end if;
  select moment_id into id from public.registrations where registrations.id=(p_action->>'registrationId')::uuid;
  select * into m from public.moments where moments.id=id for update;
  select * into r from public.registrations where registrations.id=(p_action->>'registrationId')::uuid for update;
  if not found then raise exception 'Registration not found.'; end if;
  select count(*) into n from public.registrations where moment_id=id and status in ('confirmed','attended');
  case decision
  when 'approve','waitlist' then
   if r.status not in ('pending','waitlisted') or m.starts_at<=now() or m.status not in ('published','full') then raise exception 'This request cannot be approved.'; end if;
   if not public.irl_eligible(r.user_id,id) then raise exception 'This member is not eligible for this Moment.'; end if;
   state:=case when decision='approve' and n<m.capacity and not m.registration_closed then 'confirmed' else 'waitlisted' end;
   if state='waitlisted' and not m.waitlist_enabled then raise exception 'The guest list is full and the waitlist is closed.'; end if;
   update public.registrations set status=state,approved_at=now(),decided_by=u,updated_at=now() where registrations.id=r.id;
   perform public.irl_notify(r.user_id,'registration_approved',case when state='confirmed' then 'Your request is approved.' else 'Your request is approved for the waitlist.' end,m.title,'/moments/'||m.slug);
  when 'decline' then
   if r.status not in ('pending','waitlisted') then raise exception 'Only pending or waitlisted requests can be declined.'; end if;
   update public.registrations set status='declined',decided_by=u,updated_at=now() where registrations.id=r.id;
   perform public.irl_notify(r.user_id,'registration_declined','Your request wasn’t approved.',coalesce(r.moment_snapshot->>'title','Your previous Moment'));
  when 'attended' then
   if r.status<>'confirmed' or m.status not in ('published','full','completed') or m.starts_at>now()+interval '2 hours' then raise exception 'Only confirmed guests can be checked in, starting two hours before the Moment.'; end if;
   update public.registrations set status='attended',attended_at=now(),updated_at=now() where registrations.id=r.id;
  when 'undo-attendance' then
   if r.status<>'attended' then raise exception 'This guest has not checked in.'; end if;
   update public.registrations set status='confirmed',attended_at=null,updated_at=now() where registrations.id=r.id;
  when 'no_show' then
   if r.status<>'confirmed' or m.ends_at>now() then raise exception 'No-show is available for confirmed guests after the Moment ends.'; end if;
   update public.registrations set status='no_show',updated_at=now() where registrations.id=r.id;
  when 'cancel' then
   if r.status not in ('confirmed','pending','waitlisted') then raise exception 'This registration cannot be cancelled.'; end if;
   update public.registrations set status='cancelled',cancellation_reason=coalesce(p_action->>'reason','Cancelled by host'),updated_at=now() where registrations.id=r.id;
   perform public.irl_notify(r.user_id,'registration_cancelled','Your registration was cancelled.',coalesce(r.moment_snapshot->>'title','Your previous Moment'));
  else raise exception 'Choose a valid registration decision.';
  end case;
  if decision in ('cancel','decline','no_show') then perform public.irl_promote_waitlist(id); end if;
  perform public.irl_sync_capacity(id);
  perform public.irl_log('registration_'||decision,'registration',r.id::text,jsonb_build_object('momentId',id));
 when 'save-moment' then
  perform public.irl_require_permission('manage_moments');
  v:=p_action->'moment';id:=coalesce(nullif(v->>'id','')::uuid,gen_random_uuid());
  select * into m from public.moments where moments.id=id for update;
  was_new:=not found;
  if not was_new and m.status in ('published','full') then perform public.irl_require_permission('publish_moments'); end if;
  if not was_new and m.status in ('cancelled','completed') then raise exception 'Duplicate this Moment to create a new edition.'; end if;
  select count(*) into n from public.registrations where moment_id=id and status in ('confirmed','attended');
  if (v->>'capacity')::integer<n then raise exception 'Capacity cannot be less than the confirmed guest count.'; end if;
  if coalesce((p_action->>'publish')::boolean,false) then perform public.irl_require_permission('publish_moments'); end if;
  if not exists(select 1 from public.cities where cities.id=v->>'city_id' and active) or not exists(select 1 from public.categories where categories.id=v->>'category_id' and active) then raise exception 'Choose an active city and category.'; end if;
  if nullif(v->>'circle_id','') is not null and not exists(select 1 from public.circles where circles.id=(v->>'circle_id')::uuid and city_id=v->>'city_id' and status='active') then raise exception 'Choose an active Circle in the same city.'; end if;
  if jsonb_typeof(coalesce(v->'images','[]'))<>'array' or jsonb_array_length(coalesce(v->'images','[]'))>9 then raise exception 'Choose one cover and up to eight gallery images.'; end if;
  foreach key in array array['what_you_do','what_to_expect','what_to_bring'] loop
   if jsonb_typeof(coalesce(v->key,'[]'))<>'array' or jsonb_array_length(coalesce(v->key,'[]'))>30 or exists(select 1 from jsonb_array_elements(coalesce(v->key,'[]')) x where jsonb_typeof(x)<>'string' or length(x#>>'{}')>500) then raise exception 'Use up to thirty text items of five hundred characters.'; end if;
  end loop;
  if length(trim(coalesce(v->>'organizer','IRL Club')) ) not between 2 and 100 then raise exception 'Add a valid organizer.'; end if;
  if jsonb_typeof(coalesce(v->'questions','[]'))<>'array' or jsonb_array_length(coalesce(v->'questions','[]'))>15 then raise exception 'Use no more than fifteen questions.'; end if;
  for item in select value from jsonb_array_elements(coalesce(v->'images','[]')) loop
   select * into a from public.media where media.id=(item->>'media_id')::uuid for share;
   if not found or a.bucket<>'moment-media' or a.state<>'ready' then raise exception 'Choose an available uploaded Moment image.'; end if;
  end loop;
  insert into public.moments(id,slug,title,description,story,category_id,city_id,approximate_area,venue_name,starts_at,ends_at,capacity,price_minor,currency,payment_required,minimum_age,maximum_age,registration_mode,waitlist_enabled,what_you_do,what_to_expect,what_to_bring,suitable_for,organizer,circle_id,cancellation_cutoff_hours)
  values(id,v->>'slug',trim(v->>'title'),coalesce(v->>'description',''),coalesce(v->>'story',''),v->>'category_id',v->>'city_id',coalesce(v->>'approximate_area',''),coalesce(v->>'venue_name',''),(v->>'starts_at')::timestamptz,(v->>'ends_at')::timestamptz,(v->>'capacity')::integer,coalesce((v->>'price_minor')::integer,0),coalesce(v->>'currency','INR'),coalesce((v->>'payment_required')::boolean,false),nullif(v->>'minimum_age','')::integer,nullif(v->>'maximum_age','')::integer,coalesce(v->>'registration_mode','instant'),coalesce((v->>'waitlist_enabled')::boolean,true),array(select jsonb_array_elements_text(v->'what_you_do')),array(select jsonb_array_elements_text(v->'what_to_expect')),array(select jsonb_array_elements_text(v->'what_to_bring')),coalesce(v->>'suitable_for',''),coalesce(v->>'organizer','IRL Club'),nullif(v->>'circle_id','')::uuid,coalesce((v->>'cancellation_cutoff_hours')::integer,0))
  on conflict on constraint moments_pkey do update set slug=excluded.slug,title=excluded.title,description=excluded.description,story=excluded.story,category_id=excluded.category_id,city_id=excluded.city_id,approximate_area=excluded.approximate_area,venue_name=excluded.venue_name,starts_at=excluded.starts_at,ends_at=excluded.ends_at,capacity=excluded.capacity,price_minor=excluded.price_minor,currency=excluded.currency,payment_required=excluded.payment_required,minimum_age=excluded.minimum_age,maximum_age=excluded.maximum_age,registration_mode=excluded.registration_mode,waitlist_enabled=excluded.waitlist_enabled,what_you_do=excluded.what_you_do,what_to_expect=excluded.what_to_expect,what_to_bring=excluded.what_to_bring,suitable_for=excluded.suitable_for,organizer=excluded.organizer,circle_id=excluded.circle_id,cancellation_cutoff_hours=excluded.cancellation_cutoff_hours,updated_at=now();
  insert into public.moment_locations(moment_id,address,meeting_instructions) values(id,coalesce(v->>'address',''),coalesce(v->>'meeting_instructions','')) on conflict(moment_id) do update set address=excluded.address,meeting_instructions=excluded.meeting_instructions;
  delete from public.moment_images where moment_id=id;
  insert into public.moment_images(moment_id,media_id,kind,position) select id,(x->>'media_id')::uuid,x->>'kind',coalesce((x->>'position')::integer,0) from jsonb_array_elements(coalesce(v->'images','[]')) x;
  delete from public.moment_questions where moment_id=id;
  for item in select value from jsonb_array_elements(coalesce(v->'questions','[]')) loop
   if jsonb_array_length(coalesce(v->'questions','[]'))>15 then raise exception 'Use no more than 15 registration questions.'; end if;
   if jsonb_typeof(coalesce(item->'options','[]'))<>'array' then raise exception 'Use valid question options.'; end if;
   if item->>'kind' in ('single_choice','multiple_choice') and (jsonb_array_length(coalesce(item->'options','[]'))<2 or jsonb_array_length(item->'options')>12) then raise exception 'Choice questions need between two and twelve options.'; end if;
   if exists(select 1 from jsonb_array_elements(coalesce(item->'options','[]')) x where jsonb_typeof(x)<>'string' or length(trim(x#>>'{}')) not between 1 and 200) or (select count(distinct trim(x)) from jsonb_array_elements_text(coalesce(item->'options','[]')) x)<>jsonb_array_length(coalesce(item->'options','[]')) then raise exception 'Use unique, nonempty options up to two hundred characters.'; end if;
   insert into public.moment_questions(id,moment_id,label,kind,required,options,position) values(coalesce(nullif(item->>'id','')::uuid,gen_random_uuid()),id,item->>'label',item->>'kind',coalesce((item->>'required')::boolean,false),case when item->>'kind' in ('single_choice','multiple_choice') then array(select trim(x) from jsonb_array_elements_text(item->'options') x) else '{}'::text[] end,coalesce((item->>'position')::integer,0));
  end loop;
  if not was_new and m.status in ('published','full') then perform public.irl_validate_publish(id); end if;
  if coalesce((p_action->>'publish')::boolean,false) then perform public.irl_validate_publish(id);update public.moments set status='published',registration_closed=false,published_at=coalesce(published_at,now()) where moments.id=id; end if;
  perform public.irl_promote_waitlist(id);
  if not was_new and public.irl_moment_public(id) then
   for target in select user_id from public.registrations where moment_id=id and status in ('pending','confirmed','waitlisted') loop perform public.irl_notify(target,'moment_updated','Your Moment has an update.',v->>'title','/moments/'||(v->>'slug')); end loop;
  end if;
  perform public.irl_log(case when was_new then 'moment_created' else 'moment_edited' end,'moment',id::text);
  if coalesce((p_action->>'publish')::boolean,false) then perform public.irl_log('moment_published','moment',id::text); end if;
  eid:=id;
 when 'moment-status' then
  perform public.irl_require_permission('publish_moments');id:=(p_action->>'momentId')::uuid;state:=p_action->>'status';
  select * into m from public.moments where moments.id=id for update;
  if not found then raise exception 'Moment not found.'; end if;
  if m.status in ('cancelled','completed') then raise exception 'Duplicate this Moment for a new edition.'; end if;
  if state='published' then perform public.irl_validate_publish(id);
  elsif state='completed' and m.ends_at>now() then raise exception 'Complete a Moment after it ends.';
  elsif state='cancelled' and length(trim(coalesce(p_action->>'reason','')))<10 then raise exception 'Explain the cancellation in at least ten characters.';
  elsif state not in ('draft','full','completed','cancelled') then raise exception 'Choose a valid Moment state.'; end if;
  if state in ('full','completed') and (m.published_at is null or m.status not in ('published','full')) then raise exception 'Publish this Moment first.'; end if;
  update public.moments set status=state,registration_closed=(state='full'),published_at=case when state='published' then coalesce(published_at,now()) else published_at end,cancellation_reason=case when state='cancelled' then p_action->>'reason' else cancellation_reason end,updated_at=now() where moments.id=id;
  for target in select user_id from public.registrations where moment_id=id and status in ('pending','confirmed','waitlisted','attended') loop
   perform public.irl_notify(target,case when state='cancelled' then 'moment_cancelled' else 'moment_updated' end,case when state='cancelled' then 'Your Moment was cancelled.' else 'Your Moment has an update.' end,coalesce((select moment_snapshot->>'title' from public.registrations where moment_id=id and user_id=target),'Your previous Moment')||case when state='cancelled' then ': '||(p_action->>'reason') else '' end,'/my-moments');
  end loop;
  if state='cancelled' then update public.registrations set status='cancelled',updated_at=now(),cancellation_reason=p_action->>'reason' where moment_id=id and status in ('pending','confirmed','waitlisted'); end if;
  if state='published' then perform public.irl_promote_waitlist(id); end if;
  perform public.irl_log('moment_'||case when state='draft' then 'unpublished' else state end,'moment',id::text,jsonb_build_object('reason',p_action->>'reason'));
 when 'duplicate-moment' then
  perform public.irl_require_permission('manage_moments');id:=(p_action->>'momentId')::uuid;eid:=gen_random_uuid();
  insert into public.moments(id,slug,title,description,story,category_id,city_id,approximate_area,venue_name,starts_at,ends_at,capacity,price_minor,currency,payment_required,minimum_age,maximum_age,registration_mode,waitlist_enabled,what_you_do,what_to_expect,what_to_bring,suitable_for,organizer,circle_id,cancellation_cutoff_hours)
   select eid,slug||'-'||substr(eid::text,1,8),left(title||' — copy',140),description,story,category_id,city_id,approximate_area,venue_name,starts_at,ends_at,capacity,price_minor,currency,payment_required,minimum_age,maximum_age,registration_mode,waitlist_enabled,what_you_do,what_to_expect,what_to_bring,suitable_for,organizer,circle_id,cancellation_cutoff_hours from public.moments where moments.id=id;
  if not found then raise exception 'Moment not found.'; end if;
  insert into public.moment_locations select eid,address,meeting_instructions from public.moment_locations where moment_id=id;
  insert into public.moment_images(moment_id,media_id,kind,position) select eid,media_id,kind,position from public.moment_images where moment_id=id;
  insert into public.moment_questions(moment_id,label,kind,required,options,position) select eid,label,kind,required,options,position from public.moment_questions where moment_id=id;
  perform public.irl_log('moment_duplicated','moment',eid::text,jsonb_build_object('originalId',id));
 when 'save-circle' then
  perform public.irl_require_permission('manage_circles');v:=p_action->'circle';id:=coalesce(nullif(v->>'id','')::uuid,gen_random_uuid());
  if length(trim(coalesce(v->>'name',''))) not between 2 and 100 or length(coalesce(v->>'organizer','IRL Club')) not between 2 and 100 then raise exception 'Add a valid Circle name and organizer.'; end if;
  if not exists(select 1 from public.cities where cities.id=v->>'city_id' and active) or not exists(select 1 from public.categories where categories.id=v->>'category_id' and active) then raise exception 'Choose an active city and category.'; end if;
  if nullif(v->>'image_media_id','') is not null then select * into a from public.media where media.id=(v->>'image_media_id')::uuid for share; if not found or a.state<>'ready' or a.bucket<>'moment-media' then raise exception 'Choose an available Circle image.'; end if; end if;
  insert into public.circles(id,name,description,category_id,city_id,image_media_id,organizer,status) values(id,v->>'name',coalesce(v->>'description',''),v->>'category_id',v->>'city_id',nullif(v->>'image_media_id','')::uuid,coalesce(v->>'organizer','IRL Club'),coalesce(v->>'status','active'))
  on conflict on constraint circles_pkey do update set name=excluded.name,description=excluded.description,category_id=excluded.category_id,city_id=excluded.city_id,image_media_id=excluded.image_media_id,organizer=excluded.organizer,status=excluded.status,updated_at=now();
  for target in select user_id from public.circle_members where circle_id=id loop perform public.irl_notify(target,'circle_update','Your Circle has an update.',v->>'name','/circles/'||id::text); end loop;
  perform public.irl_log('circle_saved','circle',id::text);eid:=id;
 when 'member-status' then
  perform public.irl_require_permission('suspend_users');target:=(p_action->>'memberId')::uuid;
  if exists(select 1 from public.platform_owner where user_id=target) then raise exception 'The owner cannot be suspended.'; end if;
  if target=u then raise exception 'You cannot suspend yourself.'; end if;
  state:=p_action->>'status';if state not in ('active','suspended') then raise exception 'Choose a valid member state.'; end if;
  if state='suspended' and length(trim(coalesce(p_action->>'reason','')))<10 then raise exception 'Record a suspension reason of at least ten characters.'; end if;
  update public.profiles set status=state,suspension_reason=case when state='suspended' then p_action->>'reason' else '' end,updated_at=now() where profiles.id=target;
  if not found then raise exception 'Member not found.'; end if;
  perform public.irl_log(case when state='active' then 'user_unsuspended' else 'user_suspended' end,'profile',target::text,jsonb_build_object('reason',p_action->>'reason'));
 when 'report' then
  id:=nullif(p_action->>'momentId','')::uuid;target:=nullif(p_action->>'userId','')::uuid;
  if id is not null and not exists(select 1 from public.moments where moments.id=id and (public.irl_moment_public(id) or exists(select 1 from public.registrations where moment_id=id and user_id=u))) then raise exception 'Moment not found.'; end if;
  if target is not null then
   if target=u or not exists(select 1 from public.profiles where profiles.id=target) or not exists(select 1 from public.registrations ra join public.registrations rb on rb.moment_id=ra.moment_id where ra.user_id=u and rb.user_id=target and ra.status='attended' and rb.status='attended') then raise exception 'Report people you have met through an attended Moment.'; end if;
  end if;
  insert into public.reports(reporter_id,moment_id,reported_user_id,reason) values(u,id,target,trim(p_action->>'reason')) returning reports.id into eid;
 when 'report-status' then
  perform public.irl_require_permission('manage_reports');id:=(p_action->>'reportId')::uuid;
  if p_action->>'status' not in ('resolved','dismissed') or length(trim(coalesce(p_action->>'resolution',''))) not between 3 and 2000 then raise exception 'Add a resolution note and choose a valid status.'; end if;
  update public.reports set status=p_action->>'status',resolution=p_action->>'resolution',resolved_by=u,resolved_at=now() where reports.id=id and status='open';
  if not found then raise exception 'This report has already been reviewed.'; end if;
  perform public.irl_log('report_'||(p_action->>'status'),'report',id::text);
 when 'feedback' then
  select * into r from public.registrations where registrations.id=(p_action->>'registrationId')::uuid and user_id=u;
  if not found or r.status<>'attended' then raise exception 'Feedback is available after attendance is confirmed.'; end if;
  insert into public.feedback(registration_id,rating,note) values(r.id,(p_action->>'rating')::integer,coalesce(p_action->>'note','')) on conflict(registration_id) do update set rating=excluded.rating,note=excluded.note;
 when 'mark-notices' then
  update public.notifications set read_at=now() where user_id=u and read_at is null;
 when 'connection' then
  id:=(p_action->>'momentId')::uuid;target:=(p_action->>'userId')::uuid;
  if not coalesce((select (feature_flags->>'connections')::boolean from public.platform_settings where singleton),false) then raise exception 'Connections are currently closed.'; end if;
  perform 1 from public.moments where moments.id=id for update;
  perform 1 from public.profiles where profiles.id in (u,target) order by profiles.id for share;
  perform pg_advisory_xact_lock(hashtextextended(least(u::text,target::text)||greatest(u::text,target::text),0));
  if not public.irl_connection_allowed(id,u,target) then raise exception 'Connect with people who attended the same Moment and opted in.'; end if;
  -- Ordered profile locks and a stable pair lock coordinate opt-out, blocking and mutual choices.
  if coalesce((p_action->>'chosen')::boolean,true) then
   insert into public.connections(moment_id,requester_id,recipient_id) values(id,u,target) on conflict do nothing;
   if exists(select 1 from public.connections where moment_id=id and requester_id=target and recipient_id=u) then
    update public.connections set status='connected' where moment_id=id and ((requester_id=u and recipient_id=target) or (requester_id=target and recipient_id=u)) and status<>'connected';
    if found then
     perform public.irl_notify(u,'mutual_connection','A familiar face, a mutual connection.',(select display_name from public.profiles where profiles.id=target),'/connections');
     perform public.irl_notify(target,'mutual_connection','A familiar face, a mutual connection.',(select display_name from public.profiles where profiles.id=u),'/connections');
    end if;
   end if;
  else
   delete from public.connections where moment_id=id and requester_id=u and recipient_id=target;
   update public.connections set status='pending' where moment_id=id and requester_id=target and recipient_id=u;
  end if;
 when 'block' then
  target:=(p_action->>'userId')::uuid;if target=u then raise exception 'You cannot block yourself.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(u::text,target::text)||greatest(u::text,target::text),0));
  if coalesce((p_action->>'blocked')::boolean,true) then
   if not exists(select 1 from public.registrations ra join public.registrations rb on rb.moment_id=ra.moment_id where ra.user_id=u and rb.user_id=target and ra.status='attended' and rb.status='attended') then raise exception 'Block people you have met through an attended Moment.'; end if;
   insert into public.user_blocks(blocker_id,blocked_id) values(u,target) on conflict do nothing;
   delete from public.connections where (requester_id=u and recipient_id=target) or (requester_id=target and recipient_id=u);
  else delete from public.user_blocks where blocker_id=u and blocked_id=target; end if;
 when 'admin-set' then
  if not public.irl_is_owner() then raise exception 'Only the owner can assign administrators and permissions.'; end if;
  email:=lower(trim(p_action->>'email'));select auth.users.id into target from auth.users where lower(auth.users.email)=email and email_confirmed_at is not null;
  if target is null then raise exception 'Ask this person to sign up and verify their email first.'; end if;
  if exists(select 1 from public.platform_owner where user_id=target) then raise exception 'The owner role cannot be changed.'; end if;
  state:=coalesce(p_action->>'role','admin');if state not in ('admin','member') then raise exception 'Only member or administrator roles can be assigned.'; end if;
  if jsonb_typeof(coalesce(p_action->'permissions','[]'))<>'array' or jsonb_array_length(coalesce(p_action->'permissions','[]'))>15 then raise exception 'Choose valid permissions.'; end if;
  v:=jsonb_build_object('role',(select role from public.user_roles where user_id=target),'permissions',(select coalesce(jsonb_agg(permission),'[]') from public.admin_permissions where user_id=target));
  for perm in select jsonb_array_elements_text(coalesce(p_action->'permissions','[]')) loop
   if not exists(select 1 from public.permission_catalog where permission_catalog.id=perm) then raise exception 'Unknown permission: %',perm; end if;
  end loop;
  update public.user_roles set role=state,active=coalesce((p_action->>'active')::boolean,true),updated_at=now() where user_id=target;
  delete from public.admin_permissions where user_id=target;
  if state='admin' then insert into public.admin_permissions(user_id,permission) select distinct target,value from jsonb_array_elements_text(coalesce(p_action->'permissions','[]')) value; end if;
  if state='member' then perform public.irl_log('admin_removed','user_role',target::text,v); elsif v->>'role'='member' then perform public.irl_log('admin_added','user_role',target::text); end if;
  perform public.irl_log('admin_permissions_changed','user_role',target::text,jsonb_build_object('before',v,'role',state,'active',p_action->'active','permissions',p_action->'permissions'));
 when 'settings' then
  perform public.irl_require_permission('manage_settings');v:=p_action->'settings';
  if not exists(select 1 from public.cities where cities.id=v->>'city_id' and active) then raise exception 'Choose an active default city.'; end if;
  if jsonb_typeof(v->'feature_flags') is distinct from 'object' or jsonb_typeof(v->'feature_flags'->'circles') is distinct from 'boolean' or jsonb_typeof(v->'feature_flags'->'connections') is distinct from 'boolean' then raise exception 'Choose valid feature switches.'; end if;
  if coalesce(v->>'support_email','')<>'' and (length(v->>'support_email')>254 or v->>'support_email' !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'Enter a valid support email.'; end if;
  update public.platform_settings set city_id=v->>'city_id',default_host=v->>'default_host',support_email=coalesce(v->>'support_email',''),cancellation_policy=v->>'cancellation_policy',feature_flags=coalesce(v->'feature_flags',feature_flags),updated_at=now() where singleton;
  if length(coalesce(v->>'default_host','')) not between 2 and 100 or length(coalesce(v->>'cancellation_policy','')) not between 10 and 2000 then raise exception 'Add a valid host and cancellation policy.'; end if;
  perform public.irl_log('settings_changed','platform','settings');
 when 'payment-settings' then
  perform public.irl_require_permission('manage_payments');
  update public.platform_settings set payment_provider=p_action->>'provider',payments_enabled=false,updated_at=now() where singleton;
  perform public.irl_log('payment_configuration_changed','platform','payments',jsonb_build_object('provider',p_action->>'provider','enabled',false));
 when 'save-category' then
  perform public.irl_require_permission('manage_categories');v:=p_action->'category';
  if nullif(v->>'image_media_id','') is not null then select * into a from public.media where media.id=(v->>'image_media_id')::uuid for share; if not found or a.bucket<>'moment-media' or a.state<>'ready' then raise exception 'Choose an available category image.'; end if; end if;
  if coalesce(v->>'image','')<>'' and v->>'image' !~ '^/images/[a-z0-9-]+\.webp$' then raise exception 'Choose a bundled photo or an uploaded image; never save signed URLs.'; end if;
  if length(coalesce(v->>'description',''))>2000 then raise exception 'Use a category description up to two thousand characters.'; end if;
  insert into public.categories(id,name,image,image_media_id,description,sort_order,active) values(v->>'id',v->>'name',case when nullif(v->>'image_media_id','') is null then coalesce(v->>'image','') else '' end,nullif(v->>'image_media_id','')::uuid,coalesce(v->>'description',''),coalesce((v->>'sort_order')::integer,0),coalesce((v->>'active')::boolean,true)) on conflict on constraint categories_pkey do update set name=excluded.name,image=excluded.image,image_media_id=excluded.image_media_id,description=excluded.description,sort_order=excluded.sort_order,active=excluded.active;
  perform public.irl_log('category_saved','category',v->>'id');
 when 'save-city' then
  perform public.irl_require_permission('manage_settings');v:=p_action->'city';
  if coalesce((v->>'active')::boolean,true)=false and exists(select 1 from public.platform_settings where city_id=v->>'id') then raise exception 'Choose another default city before archiving this one.'; end if;
  if not exists(select 1 from pg_timezone_names where name=coalesce(v->>'timezone','Asia/Kolkata')) then raise exception 'Choose a valid IANA time zone.'; end if;
  insert into public.cities(id,name,region,timezone,active) values(v->>'id',v->>'name',coalesce(v->>'region',''),coalesce(v->>'timezone','Asia/Kolkata'),coalesce((v->>'active')::boolean,true)) on conflict on constraint cities_pkey do update set name=excluded.name,region=excluded.region,timezone=excluded.timezone,active=excluded.active;
  perform public.irl_log('city_saved','city',v->>'id');
 when 'announcement' then
  perform public.irl_require_permission('manage_announcements');
  if length(trim(coalesce(p_action->>'title','')))<3 or length(coalesce(p_action->>'body','')) not between 10 and 1000 then raise exception 'Write a title and an announcement between 10 and 1000 characters.'; end if;
  insert into public.notifications(user_id,kind,title,body,link) select profiles.id,'community_announcement',left(p_action->>'title',140),p_action->>'body','/my-moments' from public.profiles where status='active';
  perform public.irl_log('community_announcement','platform','announcement',jsonb_build_object('title',p_action->>'title'));
 when 'register-media' then
  v:=p_action->'media';
  if v->>'bucket'='moment-media' then perform public.irl_require_permission('manage_media');
  elsif v->>'bucket'<>'avatars' then raise exception 'Choose a valid media bucket.'; end if;
  if split_part(v->>'path','/',1)<>u::text or not (v->>'path' ~ '^[a-f0-9-]+/[a-f0-9-]+\.(jpg|jpeg|png|webp)$') then raise exception 'Use your own upload folder and an allowed image type.'; end if;
  if (v->>'size_bytes')::integer not between 1 and (case when v->>'bucket'='avatars' then 3145728 else 5242880 end) or (v->>'bucket'='moment-media' and length(trim(coalesce(v->>'alt',''))) not between 5 and 240) then raise exception 'Use an image within the bucket limit and meaningful alt text.'; end if;
  if not exists(select 1 from storage.objects where bucket_id=v->>'bucket' and name=v->>'path') then raise exception 'Finish uploading the image before saving it.'; end if;
  insert into public.media(bucket,path,mime_type,size_bytes,alt,uploaded_by) values(v->>'bucket',v->>'path',v->>'mime_type',(v->>'size_bytes')::integer,coalesce(v->>'alt',''),u) returning media.id into eid;
  if v->>'bucket'='moment-media' then perform public.irl_log('media_uploaded','media',eid::text); end if;
 when 'media-alt' then
  id:=(p_action->>'mediaId')::uuid;select * into a from public.media where media.id=id;
  if not found then raise exception 'Image not found.'; end if;
  if a.bucket='moment-media' then perform public.irl_require_permission('manage_media');elsif a.uploaded_by<>u then perform public.irl_require_permission('manage_users');end if;
  if length(trim(coalesce(p_action->>'alt',''))) not between 5 and 240 then raise exception 'Describe this photo in five to two hundred forty characters.'; end if;
  update public.media set alt=trim(p_action->>'alt') where media.id=id;
  perform public.irl_log('media_changed','media',id::text);
 when 'prepare-media-delete' then
  id:=(p_action->>'mediaId')::uuid;select * into a from public.media where media.id=id for update;
  if not found then raise exception 'Image not found.'; end if;
  if a.bucket='moment-media' then perform public.irl_require_permission('manage_media');elsif a.uploaded_by<>u then perform public.irl_require_permission('manage_users');end if;
  if exists(select 1 from public.moment_images where media_id=id) or exists(select 1 from public.circles where image_media_id=id) or exists(select 1 from public.categories where image_media_id=id) or exists(select 1 from public.profiles where avatar_path=a.path) then raise exception 'Replace or remove this image from its Moment, Circle, category, or profile before deleting it.';end if;
  update public.media set state='deleting' where media.id=id;
  perform public.irl_log('media_deletion_prepared','media',id::text);
 when 'finalize-media-delete' then
  id:=(p_action->>'mediaId')::uuid;select * into a from public.media where media.id=id for update;
  if not found or a.state<>'deleting' then raise exception 'Prepare this deletion first.';end if;
  if a.bucket='moment-media' then perform public.irl_require_permission('manage_media');elsif a.uploaded_by<>u then perform public.irl_require_permission('manage_users');end if;
  if exists(select 1 from storage.objects where bucket_id=a.bucket and name=a.path) then raise exception 'The storage file has not been deleted. Retry the deletion.';end if;
  delete from public.media where media.id=id;
  perform public.irl_log('media_deleted','media',id::text);
 else raise exception 'Choose a supported action.';
 end case;
 return jsonb_build_object('ok',true,'entityId',eid);
end $$;

create or replace function public.irl_validate_publish(p_moment uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.moments;
begin
 select * into m from public.moments where id=p_moment;
 if (m.status='draft' and m.starts_at<=now()) or m.ends_at<=m.starts_at then raise exception 'Choose a future start and an end after it.'; end if;
 if length(trim(m.description))<30 or length(trim(m.story))<30 or length(trim(m.approximate_area))<2 or length(trim(m.venue_name))<2 then raise exception 'Add a clear description, story, area, and venue before publishing.';end if;
 if m.price_minor>0 or m.payment_required then raise exception 'Publish free Moments during the pilot. Payment processing is not connected.';end if;
 if not exists(select 1 from public.moment_locations where moment_id=p_moment and length(trim(address))>=5) then raise exception 'Add the confirmed meeting address.';end if;
 if not exists(select 1 from public.moment_images i join public.media a on a.id=i.media_id where i.moment_id=p_moment and i.kind='cover' and length(trim(a.alt))>=5 and a.state='ready') then raise exception 'Upload a cover with meaningful alt text before publishing.';end if;
 if not exists(select 1 from public.categories where id=m.category_id and active) or not exists(select 1 from public.cities where id=m.city_id and active) then raise exception 'Choose an active city and category.';end if;
end $$;
create or replace function public.irl_peers(p_moment uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.irl_require_member(); result jsonb;
begin
 if not coalesce((select (feature_flags->>'connections')::boolean from public.platform_settings where singleton),false) then return '[]'; end if;
 if not public.irl_moment_public(p_moment) or not exists(select 1 from public.registrations where user_id=u and moment_id=p_moment and status='attended') then raise exception 'Connections open after you attend this Moment.'; end if;
 if not exists(select 1 from public.profiles where id=u and allow_connections) then return '[]'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.display_name,'avatarPath',p.avatar_path,'chosen',exists(select 1 from public.connections x where x.requester_id=u and x.recipient_id=p.id and x.moment_id=p_moment),'mutual',exists(select 1 from public.connections x where x.requester_id=u and x.recipient_id=p.id and x.status='connected' and x.moment_id=p_moment))), '[]') into result
 from public.profiles p join public.registrations r on r.user_id=p.id and r.moment_id=p_moment and r.status='attended'
 where public.irl_connection_allowed(p_moment,u,p.id);
 return result;
end $$;

create or replace function public.irl_bootstrap(p_city_id text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb; staff boolean; reg_staff boolean; city text;
begin
 staff:=exists(select 1 from public.user_roles r join public.profiles p on p.id=r.user_id where r.user_id=u and r.role in ('owner','admin') and r.active and p.status='active');
 reg_staff:=public.irl_permission('manage_registrations') or public.irl_permission('approve_registrations');
 city:=coalesce((select id from public.cities where id=p_city_id and active),(select c.id from public.profiles p join public.cities c on c.id=p.city_id and c.active where p.id=u),(select city_id from public.platform_settings where singleton));
 result:=jsonb_build_object(
  'memberId',u,'isAdmin',staff,'isOwner',public.irl_is_owner(),'selectedCity',city,
  'permissions',coalesce((select jsonb_agg(id) from public.permission_catalog where public.irl_permission(id)),'[]'),
  'permissionCatalog',case when public.irl_is_owner() or public.irl_permission('manage_admins') then (select jsonb_agg(to_jsonb(c)) from public.permission_catalog c) else '[]'::jsonb end,
  'profile',coalesce((select to_jsonb(p) from public.profiles p where id=u),'{}'),
  'cities',coalesce((select jsonb_agg(to_jsonb(c) order by name) from public.cities c where c.active or public.irl_permission('manage_settings')),'[]'),
  'categories',coalesce((select jsonb_agg(to_jsonb(c) order by sort_order,name) from public.categories c where c.active or public.irl_permission('manage_settings')),'[]'),
  'settings',(select to_jsonb(s) from public.platform_settings s where singleton),
  'moments',coalesce((select jsonb_agg(payload order by starts_at) from (
   select m.starts_at,to_jsonb(m)||jsonb_build_object(
    'category_name',c.name,'timezone',(select timezone from public.cities where id=m.city_id),
    'registered_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status in ('confirmed','attended')),
    'pending_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='pending'),
    'waitlist_count',(select count(*) from public.registrations r where r.moment_id=m.id and r.status='waitlisted'),
    'images',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'media_id',a.id,'path',a.path,'alt',a.alt,'kind',i.kind,'position',i.position) order by case when i.kind='cover' then 0 else 1 end,i.position) from public.moment_images i join public.media a on a.id=i.media_id where i.moment_id=m.id),'[]'),
    'questions',coalesce((select jsonb_agg(to_jsonb(q) order by q.position) from public.moment_questions q where q.moment_id=m.id),'[]'),
    'location',case when public.irl_location_read(m.id) then (select to_jsonb(l) from public.moment_locations l where l.moment_id=m.id) else null end
   ) as payload from public.moments m join public.categories c on c.id=m.category_id
   where (m.city_id=city and public.irl_moment_public(m.id)) or public.irl_moment_host()
   order by m.starts_at desc limit 500) z),'[]'),
  'registrations',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('payment_status',coalesce((select case when pay.status='created' then 'pending' when pay.status='partially_refunded' then 'refunded' else pay.status end from public.payments pay where pay.registration_id=r.id order by pay.created_at desc limit 1),'not_required'),'name',p.display_name,'email',case when reg_staff then a.email else null end,'answers',coalesce((select jsonb_agg(to_jsonb(x)) from public.registration_answers x where x.registration_id=r.id),'[]')) order by r.registered_at desc) from public.registrations r join public.profiles p on p.id=r.user_id join auth.users a on a.id=r.user_id where r.user_id=u or reg_staff),'[]'),
  'saved',coalesce((select jsonb_agg(moment_id) from public.saved_moments where user_id=u),'[]'),
  'circleMemberships',coalesce((select jsonb_agg(circle_id) from public.circle_members where user_id=u),'[]'),
  'circles',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('category_name',k.name,'image_path',a.path,'member_count',(select count(*) from public.circle_members x where x.circle_id=c.id))) from public.circles c join public.categories k on k.id=c.category_id left join public.media a on a.id=c.image_media_id where public.irl_permission('manage_circles') or exists(select 1 from public.circle_members x where x.circle_id=c.id and x.user_id=u) or (c.city_id=city and public.irl_circle_public(c.id))),'[]'),
  'notifications',coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc) from (select * from public.notifications where user_id=u order by created_at desc limit 100) n),'[]'),
  'members',case when public.irl_permission('manage_users') or public.irl_is_owner() then coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('email',a.email)) from public.profiles p join auth.users a on a.id=p.id),'[]') else '[]'::jsonb end,
  'reports',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.reports r where r.reporter_id=u or public.irl_permission('manage_reports')),'[]'),
  'activity',case when public.irl_permission('view_audit_log') then coalesce((select jsonb_agg(to_jsonb(l) order by created_at desc) from (select * from public.admin_activity_log order by created_at desc limit 200) l),'[]') else '[]'::jsonb end,
  'media',coalesce((select jsonb_agg(to_jsonb(a) order by created_at desc) from public.media a where (a.bucket='avatars' and (a.uploaded_by=u or public.irl_permission('manage_users'))) or (a.bucket='moment-media' and (public.irl_permission('manage_media') or public.irl_permission('manage_moments') or public.irl_permission('manage_circles') or public.irl_permission('manage_categories')))),'[]'),
  'admins',case when public.irl_is_owner() or public.irl_permission('manage_admins') then coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('name',p.display_name,'email',a.email,'permissions',coalesce((select jsonb_agg(permission) from public.admin_permissions x where x.user_id=r.user_id),'[]'))) from public.user_roles r join public.profiles p on p.id=r.user_id join auth.users a on a.id=r.user_id where r.role in ('owner','admin')),'[]') else '[]'::jsonb end,
  'connections',coalesce((select jsonb_agg(to_jsonb(c)||jsonb_build_object('name',p.display_name,'avatarPath',p.avatar_path)) from public.connections c join public.profiles p on p.id=c.recipient_id where c.requester_id=u and public.irl_connection_allowed(c.moment_id,u,c.recipient_id)),'[]'),
  'blocks',coalesce((select jsonb_agg(jsonb_build_object('userId',b.blocked_id,'name',p.display_name)) from public.user_blocks b join public.profiles p on p.id=b.blocked_id where b.blocker_id=u),'[]'),
  'payments',case when public.irl_permission('manage_payments') then coalesce((select jsonb_agg(to_jsonb(p)) from public.payments p),'[]') else '[]'::jsonb end,
  'metrics',jsonb_build_object('users',case when public.irl_permission('manage_users') then (select count(*) from public.profiles) else null end,'revenueMinor',case when public.irl_permission('manage_payments') then (select coalesce(sum(amount_minor-refunded_minor),0) from public.payments where status in ('paid','partially_refunded')) else null end)
 );
 return result;
end $$;

revoke all on function public.irl_action(jsonb),public.irl_validate_publish(uuid),public.irl_bootstrap(text),public.irl_peers(uuid) from public,anon,authenticated;
grant execute on function public.irl_action(jsonb),public.irl_peers(uuid) to authenticated;
grant execute on function public.irl_bootstrap(text) to anon,authenticated;
commit;
