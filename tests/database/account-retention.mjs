export async function accountRetentionChecks({db,ids,sql,as,action,state,test,rejects,assert}){
 let retainedSnapshots={};
 await test('Auth deletion trigger and new helper are private and Owner deletion is rejected',async()=>{
  await as('a');await rejects(()=>sql('delete from auth.users where id=$1',[ids.a]),/permission denied/);
  await rejects(()=>sql('select public.irl_retain_deleted_auth_user()'),/permission denied/);
  await db.exec('reset role');await rejects(()=>sql('delete from auth.users where id=$1',[ids.owner]),/Owner cannot be deleted/);
  assert.equal((await sql('select id from auth.users where id=$1',[ids.owner])).length,1);
 });
 await test('Storage ownership fails safely without deleting an account or its profile',async()=>{
  await db.exec('reset role');await sql('alter table storage.objects add column owner_id text');const path=ids.b+'/owned-file-control.png';await sql("insert into storage.objects(bucket_id,name,owner_id)values('avatars',$1,$2)",[path,ids.b]);
  await rejects(()=>sql('delete from auth.users where id=$1',[ids.b]),/owns Storage files/);
  assert.equal((await sql('select auth_deleted_at from public.profiles where id=$1',[ids.b]))[0].auth_deleted_at,null);
  assert.equal((await sql('select id from auth.users where id=$1',[ids.b])).length,1);await sql('delete from storage.objects where name=$1',[path]);
 });
 await test('Database Auth deletion retains exact registration answers and participation rows',async()=>{
  await db.exec('reset role');
  const tables=['registrations','registration_answers','circle_members','connections','reports','payments','feedback','registration_reapplication_history'];
  retainedSnapshots={};
  for(const t of tables){const exists=(await sql('select to_regclass($1) as name',['public.'+t]))[0].name;if(exists)retainedSnapshots[t]=await sql(`select to_jsonb(x) as row from public.${t} x order by to_jsonb(x)::text`);}
  await db.exec('create role supabase_auth_admin;grant usage on schema auth to supabase_auth_admin;grant select,delete on auth.users to supabase_auth_admin;set role supabase_auth_admin');await sql('delete from auth.users where id=$1',[ids.a]);await db.exec('reset role');
  assert.equal((await sql('select id from auth.users where id=$1',[ids.a])).length,0);
  for(const [t,before] of Object.entries(retainedSnapshots))assert.deepEqual(await sql(`select to_jsonb(x) as row from public.${t} x order by to_jsonb(x)::text`),before,t);
 });
 await test('Retained profile is anonymized and permissions disabled with separate source-labelled audit',async()=>{
  await db.exec('reset role');const p=(await sql('select * from public.profiles where id=$1',[ids.a]))[0];
  assert.equal(p.display_name,'Deleted member');assert.equal(p.auth_user_id,null);assert.ok(p.auth_deleted_at);assert.equal(p.avatar_path,null);assert.equal(p.birth_date,null);assert.equal(p.bio,'');assert.deepEqual(p.interests,[]);assert.equal(p.allow_connections,false);assert.equal(p.status,'suspended');
  assert.equal((await sql('select * from public.admin_permissions where user_id=$1',[ids.a])).length,0);
  assert.equal((await sql('select active from public.user_roles where user_id=$1',[ids.a]))[0].active,false);
  const logs=await sql("select * from public.admin_activity_log where action='auth_account_deleted_history_retained' and entity_id=$1",[ids.a]);assert.equal(logs.length,1);assert.equal(logs[0].actor_id,null);assert.equal(logs[0].metadata.origin,'supabase_auth_delete');
 });
 await test('Captured deleted-user identity cannot regain normal reads writes or restored access',async()=>{
  await as('a');assert.equal((await sql('select public.irl_account_active() as ok'))[0].ok,false);assert.deepEqual((await state()).moments,[]);await rejects(()=>action({type:'save',ids:[],saved:true}),/Verify|suspended/);
  assert.equal((await sql('select id from public.moments')).length,0);assert.equal((await sql("select public.irl_authorize_media('avatars',$1) as ok",[ids.a+'/old-avatar.png']))[0].ok,false);await rejects(()=>sql('select auth_user_id,auth_deleted_at from public.profiles'),/permission denied/);
  await as('owner');await rejects(()=>action({type:'member-status',memberId:ids.a,status:'active'}),/deleted.*cannot be restored/);
  await db.exec('reset role');await rejects(()=>sql('delete from public.profiles where id=$1',[ids.a]),/history must be retained/);
 });
 await test('Owner retains anonymized directory detail and all deleted-user guest records',async()=>{
  await as('owner');const s=await state();assert.ok(s.members.some(p=>p.id===ids.a&&p.display_name==='Deleted member'));assert.ok(s.registrations.some(r=>r.user_id===ids.a&&r.name==='Deleted member'&&r.email===null));
  const details=(await sql('select public.irl_admin_member($1) as data',[ids.a]))[0].data;assert.equal(details.profile.name,'Deleted member');assert.equal(details.profile.email,null);assert.ok(details.registrations.length>0);
 });
 await test('New signup with reused email receives a separate identity without old history or access',async()=>{
  await db.exec('reset role');const fresh=crypto.randomUUID();await sql("insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,'a@example.test',now(),'{}')",[fresh]);
  const p=(await sql('select * from public.profiles where id=$1',[fresh]))[0];assert.equal(p.auth_user_id,fresh);assert.equal(p.auth_deleted_at,null);assert.equal(p.status,'active');assert.equal((await sql('select id from public.registrations where user_id=$1',[fresh])).length,0);
 });


}
