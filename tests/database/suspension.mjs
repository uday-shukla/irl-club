import assert from 'node:assert/strict';
export async function suspensionChecks({db,ids,sql,as,action,state,test,rejects,make}){
 ids.suspended='00000000-0000-4000-8000-000000000008';ids.moderator='00000000-0000-4000-8000-000000000009';
 await db.exec('reset role');
 for(const name of ['suspended','moderator'])await sql('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3::jsonb)',[ids[name],name+'@example.test',JSON.stringify({full_name:name})]);
 const access=async()=>(await sql('select public.irl_account_access() as result'))[0].result;
 const request=async(kind,message)=>(await sql('select public.irl_suspension_request($1,$2) as result',[kind,message]))[0].result;
 let moment,registration,appeal,support;
 await as('owner');moment=await action({type:'save-moment',moment:make('suspension-maintenance'),publish:true});
 await as('suspended');registration=(await action({type:'join',momentId:moment.entityId,answers:{},accepted:true})).registration;
 await test('active members keep discovery, private receipts and ordinary reads before suspension',async()=>{
  assert.equal((await access()).status,'active');assert.ok((await state()).moments.some(m=>m.id===moment.entityId));
  assert.equal((await sql('select id from public.profiles where id=$1',[ids.suspended])).length,1);
 });
 await as('owner');await action({type:'member-status',memberId:ids.suspended,status:'suspended',reason:'A recorded reason for the isolated suspension test.'});
 await test('suspension restricts an already authenticated identity without a token or session change',async()=>{
  await as('suspended');const s=await access();assert.equal(s.status,'suspended');assert.match(s.reason,/recorded reason/);assert.ok(s.since);
  const restricted=await state();assert.equal(restricted.profile.status,'suspended');
  for(const key of ['moments','cities','categories','registrations','saved','circleMemberships','circles','connections','notifications','members','media','reports','activity','admins','payments'])assert.deepEqual(restricted[key],[],key);
  assert.equal(restricted.isAdmin,false);assert.deepEqual(restricted.permissions,[]);
  assert.ok(!JSON.stringify(restricted).includes(registration.code));
 });
 await test('restrictive RLS denies normal SELECTs including the suspended member own private rows',async()=>{
  const columns={profiles:'id',cities:'id',categories:'id',permission_catalog:'id',moments:'id',moment_images:'id',moment_questions:'id',moment_locations:'moment_id',registrations:'id',registration_answers:'question_key',saved_moments:'moment_id',circle_members:'circle_id',circles:'id',connections:'id',user_blocks:'blocked_id',reports:'id',notifications:'id',media:'id',user_roles:'user_id',admin_permissions:'user_id',payments:'id',feedback:'registration_id',admin_activity_log:'id'};
  for(const [table,column] of Object.entries(columns))assert.equal((await sql('select '+column+' from public.'+table+' limit 1')).length,0,table);
  assert.equal((await sql('select city_id from public.platform_settings')).length,0);
  assert.equal((await sql('select name from storage.objects')).length,0);
 });
 await test('internal loader bypass and all ordinary action families remain denied while suspended',async()=>{
  await rejects(()=>sql('select public.irl_bootstrap_before_suspension(null)'),/permission denied/);
  await rejects(()=>sql('select public.irl_peers($1)',[moment.entityId]),/suspended/);
  for(const a of [{type:'join',momentId:moment.entityId,answers:{},accepted:true},{type:'profile',profile:{name:'Bypass'}},{type:'save',ids:[],saved:true},{type:'circle',circleId:crypto.randomUUID(),joined:true},{type:'member-status',memberId:ids.suspended,status:'active'},{type:'report-status',reportId:crypto.randomUUID(),status:'resolved',resolution:'Forbidden'}])await rejects(()=>action(a),/suspended/);
  await rejects(()=>sql("insert into storage.objects(bucket_id,name) values('avatars',$1)",[ids.suspended+'/'+crypto.randomUUID()+'.webp']),/row-level security/);
 });
 await test('anonymous public browsing remains unchanged and cannot use suspended account RPCs',async()=>{
  await as(null,'anon');assert.ok((await state()).moments.some(m=>m.id===moment.entityId));
  await rejects(()=>access(),/permission denied/);await rejects(()=>request('appeal','Unauthenticated appeal'),/permission denied/);
  await as('b');assert.equal((await access()).status,'active');await rejects(()=>request('appeal','Cannot appeal for another account'),/only while/);
 });
 await test('appeals and support accept only narrow validated inputs from the suspended account',async()=>{
  await as('suspended');for(const [kind,message] of [['restore','Attempt to restore myself'],['appeal','short'],['appeal','x'.repeat(2001)],[null,'A real appeal message'],['support',null]])await rejects(()=>request(kind,message),/Choose appeal|10 and 2000/);
  appeal=await request('appeal','Please review this account suspension with the hosting team.');support=await request('support','Please explain the steps for contacting the hosting team.');
  assert.equal(appeal.alreadyOpen,false);assert.equal(support.alreadyOpen,false);assert.equal((await access()).status,'suspended');assert.equal((await access()).requests.length,2);
 });
 await test('repeated queued request calls return the same open record',async()=>{
  const repeated=await Promise.all([request('appeal','A repeated request that must be idempotent.'),request('appeal','Another concurrent copy that must not create a report.')]);
  for(const r of repeated){assert.equal(r.requestId,appeal.requestId);assert.equal(r.alreadyOpen,true);}
  assert.equal((await access()).requests.filter(r=>r.kind==='appeal').length,1);
  await db.exec('reset role');assert.equal((await sql('select id from public.reports where reporter_id=$1',[ids.suspended])).length,2);
  assert.equal((await sql("select id from public.admin_activity_log where action='suspension_appeal_submitted' and actor_id=$1",[ids.suspended])).length,1);
 });
 await test('private appeal contents are limited to the reporter help screen and authorized reports moderators',async()=>{
  await as('b');assert.ok(!(await state()).reports.some(r=>r.id===appeal.requestId));assert.equal((await access()).requests.length,0);
  await as('owner');await action({type:'admin-set',email:'moderator@example.test',role:'admin',active:true,permissions:['manage_reports']});
  await as('moderator');let s=await state();assert.equal(s.reports.find(r=>r.id===appeal.requestId).suspension_request_kind,'appeal');assert.equal(s.reports.find(r=>r.id===support.requestId).suspension_request_kind,'support');
  assert.deepEqual(s.members,[]);await rejects(()=>action({type:'member-status',memberId:ids.suspended,status:'active'}),/permission/);
  await action({type:'report-status',reportId:appeal.requestId,status:'resolved',resolution:'The team reviewed your appeal; contact us for the next steps.'});
  await as('suspended');const r=(await access()).requests.find(r=>r.id===appeal.requestId);assert.equal(r.status,'resolved');assert.match(r.resolution,/reviewed/);assert.equal((await access()).status,'suspended');
  await rejects(()=>request('appeal','A new request immediately after the first review.'),/Wait 24 hours/);
 });
 await test('authorized restoration preserves registrations, reports and suspension audit history',async()=>{
  await as('owner');await action({type:'admin-set',email:'moderator@example.test',role:'admin',active:true,permissions:['manage_reports','manage_users','suspend_users']});
  await as('moderator');await action({type:'member-status',memberId:ids.suspended,status:'active'});
  await as('suspended');assert.equal((await access()).status,'active');assert.ok((await state()).moments.some(m=>m.id===moment.entityId));assert.ok((await state()).registrations.some(r=>r.id===registration.id&&r.code===registration.code));
  await action({type:'save',ids:[moment.entityId],saved:true});assert.equal((await sql('select id from public.profiles where id=$1',[ids.suspended])).length,1);
  await as('owner');const s=await state();assert.ok(s.reports.some(r=>r.id===appeal.requestId));assert.ok(s.activity.some(l=>l.action==='user_suspended'&&l.entity_id===ids.suspended));assert.ok(s.activity.some(l=>l.action==='user_unsuspended'&&l.entity_id===ids.suspended));
 });
 await test('a suspended administrator loses read and permission privileges despite its active role',async()=>{
  await as('owner');await action({type:'member-status',memberId:ids.moderator,status:'suspended',reason:'A separate administrator suspension enforcement test.'});
  await as('moderator');assert.equal((await access()).status,'suspended');assert.equal((await state()).isAdmin,false);assert.deepEqual((await state()).members,[]);assert.equal((await sql("select public.irl_permission('suspend_users') as allowed"))[0].allowed,false);
  await rejects(()=>action({type:'member-status',memberId:ids.suspended,status:'active'}),/suspended/);
  await as('owner');await action({type:'member-status',memberId:ids.moderator,status:'active'});
 });
 await test('each new suspension permits a fresh appeal while earlier reports remain intact',async()=>{
  await as('owner');await action({type:'member-status',memberId:ids.suspended,status:'suspended',reason:'A second distinct suspension history preservation test.'});
  await as('suspended');assert.equal((await access()).requests.length,0);const second=await request('appeal','Please review the new suspension rather than the older decision.');assert.notEqual(second.requestId,appeal.requestId);
  await as('owner');assert.ok((await state()).reports.some(r=>r.id===appeal.requestId));await action({type:'member-status',memberId:ids.suspended,status:'active'});
 });
}
