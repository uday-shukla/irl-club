-- IRL Club V1. Apply to a fresh Supabase project in filename order.
begin;

create table public.cities (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (length(name) between 2 and 80),
  region text not null default '', timezone text not null default 'Asia/Kolkata',
  active boolean not null default true
);
insert into public.cities(id,name,region) values ('agra','Agra','Uttar Pradesh, India');
create table public.categories (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  name text not null unique check (length(name) between 2 and 80),
  image text not null default '', description text not null default '',
  sort_order integer not null default 0, active boolean not null default true
);
insert into public.categories(id,name,image,description,sort_order) values
 ('food-cafes','Food & Cafes','/images/coffee.webp','Coffee and easy conversations',1),
 ('photography','Photography','/images/city.webp','See familiar places differently',2),
 ('art','Art','/images/pottery.webp','Make something with your hands',3),
 ('outdoor','Outdoor','/images/forest.webp','A little more fresh air',4),
 ('games','Games','/images/games.webp','A good game, an easier hello',5),
 ('fitness','Fitness','/images/forest.webp','Move at your own pace',6),
 ('learning','Learning','/images/coffee.webp','Stay curious together',7),
 ('exploring-agra','Exploring Agra','/images/city.webp','Take the longer way around',8),
 ('music-culture','Music & Culture','/images/music.webp','Something worth listening to',9),
 ('volunteering','Volunteering','/images/picnic.webp','Give a little time together',10);

create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '' check (length(display_name)<=60),
 birth_date date, bio text not null default '' check (length(bio)<=240),
 interests text[] not null default '{}', city_id text references public.cities(id),
 avatar_path text, allow_connections boolean not null default false,
 status text not null default 'active' check (status in ('active','suspended')),
 suspension_reason text not null default '',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.platform_owner (
 singleton boolean primary key default true check(singleton),
 user_id uuid not null unique references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create table public.user_roles (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 role text not null default 'member' check(role in ('member','admin','owner')),
 active boolean not null default true, updated_at timestamptz not null default now()
);
create table public.permission_catalog (id text primary key, label text not null);
insert into public.permission_catalog values
 ('manage_moments','Create and edit Moments'),('publish_moments','Publish, unpublish, cancel and complete Moments'),
 ('manage_registrations','Manage attendance and registrations'),('approve_registrations','Review private answers and applications'),
 ('manage_users','View member records'),('suspend_users','Suspend or restore members'),
 ('manage_reports','Review safety reports'),('manage_circles','Manage Circles'),
 ('manage_media','Manage uploaded media'),('manage_payments','Manage future payment configuration'),
 ('manage_settings','Manage platform settings and cities'),('manage_categories','Manage categories'),
 ('manage_admins','View the administrator roster'),('view_audit_log','View audit history'),
 ('manage_announcements','Publish community announcements');
create table public.admin_permissions (
 user_id uuid not null references public.user_roles(user_id) on delete cascade,
 permission text not null references public.permission_catalog(id),
 primary key(user_id,permission)
);
create table public.platform_settings (
 singleton boolean primary key default true check(singleton),
 city_id text not null references public.cities(id), default_host text not null default 'IRL Club',
 support_email text not null default '', cancellation_policy text not null default 'You can cancel before the Moment starts. Please give your host as much notice as possible.',
 feature_flags jsonb not null default '{"circles":true,"connections":true}',
 payment_provider text not null default 'unconfigured' check(payment_provider in ('unconfigured','razorpay','cashfree')),
 payments_enabled boolean not null default false check (payments_enabled=false),
 updated_at timestamptz not null default now()
);
insert into public.platform_settings(city_id) values('agra');
create table public.media (
 id uuid primary key default gen_random_uuid(), bucket text not null check(bucket in ('moment-media','avatars')),
 path text not null unique, mime_type text not null check(mime_type in ('image/jpeg','image/png','image/webp')),
 size_bytes integer not null check(size_bytes between 1 and 5242880),
 alt text not null default '' check(length(alt)<=240),
 uploaded_by uuid not null references public.profiles(id) on delete restrict,
 created_at timestamptz not null default now()
);
create table public.circles (
 id uuid primary key default gen_random_uuid(), name text not null check(length(name) between 2 and 100),
 description text not null default '' check(length(description)<=2000),
 category_id text not null references public.categories(id), city_id text not null references public.cities(id),
 image_media_id uuid references public.media(id) on delete restrict,
 organizer text not null default 'IRL Club', status text not null default 'active' check(status in ('active','archived')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.moments (
 id uuid primary key default gen_random_uuid(), slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=120),
 title text not null check(length(title) between 3 and 140),
 description text not null default '' check(length(description)<=2000),
 story text not null default '' check(length(story)<=8000),
 category_id text not null references public.categories(id),city_id text not null references public.cities(id),
 approximate_area text not null default '' check(length(approximate_area)<=120),
 venue_name text not null default '' check(length(venue_name)<=160),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 capacity integer not null check(capacity between 1 and 500),
 price_minor integer not null default 0 check(price_minor>=0),currency text not null default 'INR' check(currency ~ '^[A-Z]{3}$'),
 payment_required boolean not null default false,
 minimum_age integer check(minimum_age between 0 and 120), maximum_age integer check(maximum_age between 0 and 120),
 check(minimum_age is null or maximum_age is null or maximum_age>=minimum_age),
 registration_mode text not null default 'instant' check(registration_mode in ('instant','request')),
 waitlist_enabled boolean not null default true, registration_closed boolean not null default false,
 status text not null default 'draft' check(status in ('draft','published','full','cancelled','completed')),
 what_you_do text[] not null default '{}',what_to_expect text[] not null default '{}',what_to_bring text[] not null default '{}',
 suitable_for text not null default '' check(length(suitable_for)<=500), organizer text not null default 'IRL Club',
 circle_id uuid references public.circles(id) on delete set null,
 cancellation_cutoff_hours integer not null default 0 check(cancellation_cutoff_hours between 0 and 720),
 cancellation_reason text not null default '',published_at timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.moment_locations (
 moment_id uuid primary key references public.moments(id) on delete cascade,
 address text not null default '' check(length(address)<=1000),meeting_instructions text not null default '' check(length(meeting_instructions)<=2000)
);
create table public.moment_images (
 id uuid primary key default gen_random_uuid(),moment_id uuid not null references public.moments(id) on delete cascade,
 media_id uuid not null references public.media(id) on delete restrict,
 kind text not null check(kind in ('cover','gallery')), position integer not null default 0 check(position>=0)
);
create unique index moment_one_cover on public.moment_images(moment_id) where kind='cover';
create unique index moment_unique_image on public.moment_images(moment_id,media_id);
create table public.moment_questions (
 id uuid primary key default gen_random_uuid(),moment_id uuid not null references public.moments(id) on delete cascade,
 label text not null check(length(label) between 2 and 300),
 kind text not null check(kind in ('short_text','long_text','single_choice','multiple_choice','yes_no')),
 required boolean not null default false,options text[] not null default '{}',
 position integer not null check(position>=0)
);
create index questions_by_moment on public.moment_questions(moment_id,position);
create table public.registrations (
 id uuid primary key default gen_random_uuid(),moment_id uuid not null references public.moments(id) on delete restrict,
 user_id uuid not null references public.profiles(id) on delete restrict,
 status text not null check(status in ('pending','confirmed','waitlisted','declined','cancelled','attended','no_show')),
 code text not null unique default ('IRL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12))),
 approved_at timestamptz,decided_by uuid references public.profiles(id),
 registered_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 attended_at timestamptz,cancellation_reason text not null default '',unique(moment_id,user_id)
);
create index registrations_capacity on public.registrations(moment_id,status);
create index registrations_member on public.registrations(user_id,status,registered_at desc);
create index registrations_waitlist on public.registrations(moment_id,registered_at) where status='waitlisted';
create table public.registration_answers (
 registration_id uuid not null references public.registrations(id) on delete cascade,
 question_id uuid references public.moment_questions(id) on delete set null,
 question_key uuid not null,question_label text not null,question_kind text not null,answer jsonb not null,
 primary key(registration_id,question_key)
);
create table public.saved_moments (
 user_id uuid not null references public.profiles(id) on delete cascade,
 moment_id uuid not null references public.moments(id) on delete cascade,created_at timestamptz not null default now(),
 primary key(user_id,moment_id)
);
create table public.circle_members (
 user_id uuid not null references public.profiles(id) on delete cascade,circle_id uuid not null references public.circles(id) on delete cascade,
 joined_at timestamptz not null default now(),primary key(user_id,circle_id)
);
create table public.connections (
 id uuid primary key default gen_random_uuid(),moment_id uuid not null references public.moments(id) on delete restrict,
 requester_id uuid not null references public.profiles(id) on delete cascade,
 recipient_id uuid not null references public.profiles(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','connected')),
 created_at timestamptz not null default now(),check(requester_id<>recipient_id),unique(moment_id,requester_id,recipient_id)
);
create index connection_recipient on public.connections(recipient_id,status);
create table public.user_blocks (
 blocker_id uuid not null references public.profiles(id) on delete cascade,blocked_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),check(blocker_id<>blocked_id),primary key(blocker_id,blocked_id)
);
create table public.reports (
 id uuid primary key default gen_random_uuid(),reporter_id uuid not null references public.profiles(id) on delete restrict,
 moment_id uuid references public.moments(id) on delete restrict,reported_user_id uuid references public.profiles(id) on delete restrict,
 reason text not null check(length(reason) between 10 and 2000),
 status text not null default 'open' check(status in ('open','resolved','dismissed')),
 resolution text not null default '',resolved_by uuid references public.profiles(id),
 created_at timestamptz not null default now(),resolved_at timestamptz,
 check(num_nonnulls(moment_id,reported_user_id)=1)
);
create index reports_status on public.reports(status,created_at desc);
create table public.notifications (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null,title text not null,body text not null default '',link text not null default '/my-moments' check(link ~ '^/'),
 created_at timestamptz not null default now(),read_at timestamptz
);
create index notifications_inbox on public.notifications(user_id,created_at desc);
create table public.payments (
 id uuid primary key default gen_random_uuid(),registration_id uuid not null references public.registrations(id) on delete restrict,
 amount_minor integer not null check(amount_minor>=0),currency text not null check(currency ~ '^[A-Z]{3}$'),
 provider text check(provider in ('razorpay','cashfree')),provider_reference text unique,
 status text not null default 'created' check(status in ('created','pending','paid','failed','refunded','partially_refunded')),
 refunded_minor integer not null default 0 check(refunded_minor>=0 and refunded_minor<=amount_minor),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.feedback (
 registration_id uuid primary key references public.registrations(id) on delete restrict,
 rating integer not null check(rating between 1 and 5),note text not null default '' check(length(note)<=1200),created_at timestamptz not null default now()
);
create table public.admin_activity_log (
 id bigint generated always as identity primary key,actor_id uuid references public.profiles(id) on delete restrict,
 action text not null,entity text not null,entity_id text not null,metadata jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create index admin_log_recent on public.admin_activity_log(created_at desc);
create index moments_discovery on public.moments(city_id,status,starts_at);
create index moments_category on public.moments(category_id,starts_at);

create function public.irl_new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,display_name,city_id) values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',''),60),(select city_id from public.platform_settings where singleton));
 insert into public.user_roles(user_id) values(new.id);
 return new;
end $$;
create trigger irl_on_auth_user_created after insert on auth.users for each row execute function public.irl_new_user();

create function public.irl_protect_owner() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_TABLE_NAME='platform_owner' then raise exception 'The platform owner cannot be changed through the application.'; end if;
 if TG_OP='INSERT' and new.role='owner' and not exists(select 1 from public.platform_owner where user_id=new.user_id) then raise exception 'An owner must be bootstrapped in the SQL console.'; end if;
 if TG_OP='UPDATE' and new.role='owner' and not exists(select 1 from public.platform_owner where user_id=new.user_id) then raise exception 'Owner elevation is not allowed.'; end if;
 if TG_OP in ('UPDATE','DELETE') and exists(select 1 from public.platform_owner where user_id=old.user_id) then
  if TG_OP='DELETE' then raise exception 'The owner cannot be removed.'; end if;
  if new.role<>'owner' or not new.active or new.user_id<>old.user_id then raise exception 'The owner cannot be demoted or disabled.'; end if;
 end if;
 return case when TG_OP='DELETE' then old else new end;
end $$;
create trigger protect_platform_owner before update or delete on public.platform_owner for each row execute function public.irl_protect_owner();
create trigger protect_owner_role before insert or update or delete on public.user_roles for each row execute function public.irl_protect_owner();

create function public.irl_bootstrap_owner(p_user_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=p_user_id and email_confirmed_at is not null) then raise exception 'Create and verify this user first.'; end if;
 insert into public.platform_owner(user_id) values(p_user_id);
 update public.user_roles set role='owner',active=true where user_id=p_user_id;
 if not found then raise exception 'User profile is missing.'; end if;
 insert into public.admin_activity_log(actor_id,action,entity,entity_id) values(p_user_id,'owner_initialized','platform_owner',p_user_id::text);
end $$;
-- No visitor, member, or administrator can claim ownership. Run once as postgres.
revoke all on function public.irl_bootstrap_owner(uuid) from public,anon,authenticated;
revoke all on function public.irl_new_user() from public,anon,authenticated;
revoke all on function public.irl_protect_owner() from public,anon,authenticated;

commit;
