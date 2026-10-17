import assert from 'node:assert/strict';
export async function managementChecks({db,ids,sql,as,action,state,test,rejects,make}){
 const names=['circleAdmin','directoryAdmin','connectionViewer','safetyAdmin','x','y'];
 await db.exec('reset role');
 for(let i=0;i<names.length;i++){const name=names[i];ids[name]='00000000-0000-4000-8000-'+String(20+i).padStart(12,'0');await sql('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3::jsonb)',[ids[name],name.toLowerCase()+'@example.test',JSON.stringify({full_name:name})]);}
 const member=async(user='x')=>(await sql('select public.irl_admin_member($1) as result',[ids[user]]))[0].result;
 const circle=async(id)=>(await sql('select public.irl_admin_circle($1) as result',[id]))[0].result;
 const connections=async()=>(await sql('select public.irl_admin_connections() as result'))[0].result;
 const grant=async(user,permissions,active=true)=>{await as('owner');await action({type:'admin-set',email:user.toLowerCase()+'@example.test',role:'admin',active,permissions});};
 await grant('circleAdmin',['manage_circles']);await grant('directoryAdmin',['manage_users']);await grant('connectionViewer',['view_connections']);await grant('safetyAdmin',['view_connections','manage_connections','manage_reports','view_audit_log']);
 let cid,secondCircle,moment,registration,firstChoice;
 for(const user of ['x','y']){await as(user);await action({type:'profile',profile:{name:user==='x'?'Management member X':'Management member Y',dob:'1992-06-10',bio:'Private management fixture bio',area:'Private management area',interests:['photography'],cityId:'agra',avatarPath:'',allowConnections:true}});}
 await as('owner');cid=(await action({type:'save-circle',circle:{name:'Management Circle',description:'An isolated membership-management fixture.',category_id:'photography',city_id:'agra',organizer:'Recorded test organizer',status:'active'}})).entityId;
 secondCircle=(await action({type:'save-circle',circle:{name:'Other Management Circle',description:'A second independent Circle fixture.',category_id:'photography',city_id:'agra',organizer:'Other organizer',status:'active'}})).entityId;
 const qid=crypto.randomUUID();moment=(await action({type:'save-moment',publish:true,moment:{...make('management-history'),circle_id:cid,capacity:2,questions:[{id:qid,label:'Private management introduction',kind:'short_text',required:true,options:[],position:0}]}})).entityId;
 await action({type:'save-moment',publish:true,moment:{...make('management-other-circle'),circle_id:secondCircle}});
 await as('x');registration=(await action({type:'join',momentId:moment,accepted:true,answers:{[qid]:'PRIVATE MANAGEMENT ANSWER'}})).registration;
 await action({type:'circle',circleId:cid,joined:true});await action({type:'circle',circleId:secondCircle,joined:true});
 await as('y');await action({type:'join',momentId:moment,accepted:true,answers:{[qid]:'Another private management answer'}});
 await test('Owner retains new permissions while existing admins receive no automatic connection grants',async()=>{
  await as('owner');const s=await state();for(const p of ['view_connections','manage_connections'])assert.ok(s.permissions.includes(p));
  await as('circleAdmin');assert.deepEqual((await state()).permissions,['manage_circles']);
  await as('directoryAdmin');assert.deepEqual((await state()).permissions,['manage_users']);
 });
 await test('anonymous and ordinary members cannot call any private management read RPC',async()=>{
  for(const [user,role] of [[null,'anon'],['x','authenticated']]){await as(user,role);for(const read of [()=>member(),()=>circle(cid),()=>connections()])await rejects(read,/permission/);}
 });
 await test('directory permission provides stored account facts and participation without unrelated private access',async()=>{
  await as('directoryAdmin');const d=await member();assert.equal(d.profile.email,'x@example.test');assert.ok(d.profile.emailVerifiedAt);assert.equal(d.profile.birthDate,'1992-06-10');assert.equal(d.profile.role,'member');assert.equal(d.profile.area,'Private management area');assert.equal(d.registrations.find(r=>r.id===registration.id).status,'confirmed');assert.equal(d.registrations.find(r=>r.id===registration.id).answers,null);assert.equal(d.canReadAnswers,false);assert.equal(d.connections,null);assert.equal(d.reports,null);assert.equal(d.history,null);assert.ok(d.circles.some(c=>c.id===cid&&c.joinedAt));
  assert.ok(!JSON.stringify(d).includes('PRIVATE MANAGEMENT ANSWER'));await rejects(()=>circle(cid),/permission/);await rejects(()=>connections(),/permission/);
  assert.equal((await state()).members.find(p=>p.id===ids.owner).is_owner,true);
 });
 await test('private answers require existing explicit registration permission in addition to directory access',async()=>{
  await grant('directoryAdmin',['manage_users','approve_registrations']);await as('directoryAdmin');assert.equal((await member()).registrations.find(r=>r.id===registration.id).answers[0].value,'PRIVATE MANAGEMENT ANSWER');
  await grant('directoryAdmin',['manage_users']);await as('directoryAdmin');assert.equal((await member()).registrations.find(r=>r.id===registration.id).answers,null);
 });
 await test('Circle-only administrators inspect membership and audit-derived creator without emails DOB or answers',async()=>{
  await as('circleAdmin');const d=await circle(cid);assert.equal(d.circle.organizer,'Recorded test organizer');assert.equal(d.circle.creator.id,ids.owner);assert.equal(d.circle.memberCount,1);assert.ok(d.members.some(p=>p.id===ids.x&&p.joinedAt));assert.ok(d.moments.some(m=>m.id===moment));assert.ok(!JSON.stringify(d).includes('PRIVATE MANAGEMENT ANSWER'));assert.ok(!JSON.stringify(d).includes('x@example.test'));assert.ok(!JSON.stringify(d).includes('1992-06-10'));assert.deepEqual((await state()).members,[]);await rejects(()=>member(),/permission/);await rejects(()=>connections(),/permission/);
 });
 await test('Circle removal is audited and retains platform status registrations and other memberships',async()=>{
  await as('circleAdmin');await action({type:'circle-member-remove',circleId:cid,memberId:ids.x,reason:'A recorded Circle-only removal reason.'});assert.equal((await circle(cid)).circle.memberCount,0);
  await as('x');assert.equal((await state()).profile.status,'active');assert.ok((await state()).registrations.some(r=>r.id===registration.id));assert.ok((await state()).circleMemberships.includes(secondCircle));assert.equal((await sql('select user_id from public.circle_member_restrictions where user_id=$1',[ids.x])).length,0);
  await action({type:'circle',circleId:cid,joined:true});assert.ok((await state()).circleMemberships.includes(cid));
  await as('owner');const log=(await state()).activity.find(l=>l.action==='circle_member_removed'&&l.entity_id===ids.x);assert.equal(log.metadata.reason,'A recorded Circle-only removal reason.');assert.ok(log.metadata.joinedAt);
 });
 await test('rejoining restriction blocks existing-session and forged direct requests for only its Circle',async()=>{
  await as('circleAdmin');await action({type:'circle-member-restrict',circleId:cid,memberId:ids.x,reason:'A recorded Circle-specific rejoining restriction.'});assert.equal((await circle(cid)).restrictions[0].liftedAt,null);
  await as('x');await rejects(()=>action({type:'circle',circleId:cid,joined:true}),/eligibility is restricted/);await rejects(()=>action({type:'circle',circleId:cid,joined:true,memberId:ids.y,role:'owner',isAdmin:true}),/eligibility is restricted/);
  await rejects(()=>action({type:'circle-member-restore',circleId:cid,memberId:ids.x,reason:'An unauthorized self-restoration request.'}),/permission/);await rejects(()=>sql('delete from public.circle_member_restrictions where user_id=$1',[ids.x]),/permission denied/);
  await action({type:'circle',circleId:secondCircle,joined:true});assert.equal((await state()).profile.status,'active');assert.ok((await state()).registrations.some(r=>r.id===registration.id));
 });
 await test('eligibility restoration is audited and requires the member to choose to rejoin',async()=>{
  await as('circleAdmin');await action({type:'circle-member-restore',circleId:cid,memberId:ids.x,reason:'The Circle-specific restriction was reviewed and lifted.'});
  await as('x');assert.ok(!(await state()).circleMemberships.includes(cid));await action({type:'circle',circleId:cid,joined:true});assert.ok((await state()).circleMemberships.includes(cid));
  await as('owner');const s=await state();for(const name of ['circle_member_restricted','circle_member_restriction_lifted'])assert.ok(s.activity.some(l=>l.action===name&&l.entity_id===ids.x));
 });
 await test('membership actions require permission valid targets and audited reasons; Owner remains protected',async()=>{
  await as('directoryAdmin');await rejects(()=>action({type:'circle-member-remove',circleId:cid,memberId:ids.x,reason:'A forbidden removal by a directory-only administrator.'}),/permission/);
  await as('circleAdmin');await rejects(()=>action({type:'circle-member-restrict',circleId:cid,memberId:ids.x,reason:'short'}),/reason/);await rejects(()=>action({type:'circle-member-restrict',circleId:cid,memberId:ids.x,reason:'x'.repeat(2001)}),/reason/);await rejects(()=>action({type:'circle-member-restrict',circleId:crypto.randomUUID(),memberId:ids.x,reason:'An invalid target Circle fixture.'}),/Circle not found/);await rejects(()=>action({type:'circle-member-restrict',circleId:cid,memberId:ids.owner,reason:'The Owner cannot be restricted by another administrator.'}),/Owner cannot/);await rejects(()=>action({type:'admin-set',email:'owner@example.test',role:'member',permissions:[]}),/Only the owner/);
 });
 const oldAvatar=ids.x+'/'+crypto.randomUUID()+'.webp',currentAvatar=ids.x+'/'+crypto.randomUUID()+'.webp',unrelatedAvatar=ids.y+'/'+crypto.randomUUID()+'.webp';
 for(const [user,path] of [['x',oldAvatar],['x',currentAvatar],['y',unrelatedAvatar]]){await as(user);await sql("insert into storage.objects(bucket_id,name) values('avatars',$1)",[path]);await action({type:'register-media',media:{bucket:'avatars',path,mime_type:'image/webp',size_bytes:1200,alt:'An isolated administrative avatar fixture'}});}
 await as('x');await action({type:'profile',profile:{name:'Management member X',dob:'1992-06-10',bio:'Private management fixture bio',area:'Private management area',interests:['photography'],cityId:'agra',avatarPath:currentAvatar,allowConnections:true}});
 await test('Circle avatar access is limited to displayed members current avatars',async()=>{
  await as('circleAdmin');assert.equal((await sql('select name from storage.objects where name=$1',[currentAvatar])).length,1);for(const path of [oldAvatar,unrelatedAvatar])assert.equal((await sql('select name from storage.objects where name=$1',[path])).length,0);
  await as('y');assert.equal((await sql('select name from storage.objects where name=$1',[currentAvatar])).length,0);
 });
 await db.exec('reset role');await sql("update public.moments set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' where id=$1",[moment]);
 await as('owner');for(const r of (await state()).registrations.filter(r=>r.moment_id===moment))await action({type:'registration-decision',registrationId:r.id,decision:'attended'});
 await as('x');await action({type:'connection',momentId:moment,userId:ids.y,chosen:true});
 await test('connection inspection preserves request direction and pending status without creating mutual consent',async()=>{
  await as('connectionViewer');const rows=await connections();const c=rows.find(c=>c.momentId===moment);assert.equal(c.status,'pending');assert.equal(c.requester.id,ids.x);assert.equal(c.recipient.id,ids.y);assert.ok(c.requestedAt);assert.equal(c.reciprocalRequestedAt,null);assert.equal(c.choices.length,1);assert.equal(c.reports,null);assert.equal(c.history,null);assert.ok(!('acceptedAt' in c));firstChoice=c.id;
  await rejects(()=>action({type:'connection-remove',connectionId:c.id,reason:'A viewer may inspect but may not remove.'}),/permission/);await rejects(()=>member(),/permission/);
 });
 await as('y');await action({type:'connection',momentId:moment,userId:ids.x,chosen:true});await action({type:'report',userId:ids.x,reason:'A private safety report for this actual attended connection.'});
 await test('mutual choices appear once per pair with safety reports only for authorized reviewers',async()=>{
  await as('connectionViewer');const rows=(await connections()).filter(c=>c.momentId===moment);assert.equal(rows.length,1);assert.equal(rows[0].status,'connected');assert.equal(rows[0].choices.length,2);assert.ok(rows[0].reciprocalRequestedAt);assert.equal(rows[0].reports,null);
  await as('safetyAdmin');const c=(await connections()).find(c=>c.momentId===moment);assert.ok(c.reports.some(r=>r.reason.includes('private safety report')));
  await as('directoryAdmin');assert.equal((await member()).connections,null);await grant('directoryAdmin',['manage_users','view_connections']);await as('directoryAdmin');assert.equal((await member()).connections.find(c=>c.momentId===moment).status,'connected');
 });
 await test('explicit audited connection removal clears both choices without suspending accounts',async()=>{
  await as('safetyAdmin');await rejects(()=>action({type:'connection-remove',connectionId:firstChoice,reason:'short'}),/reason/);await action({type:'connection-remove',connectionId:firstChoice,reason:'A reviewed safety reason for removing this mutual connection.'});assert.ok(!(await connections()).some(c=>c.momentId===moment));
  await as('x');assert.ok(!(await state()).connections.some(c=>c.moment_id===moment));assert.equal((await state()).profile.status,'active');await as('y');assert.ok(!(await state()).connections.some(c=>c.moment_id===moment));assert.equal((await state()).profile.status,'active');
  await as('owner');const log=(await state()).activity.find(l=>l.action==='connection_removed_for_safety'&&l.entity_id===firstChoice);assert.equal(log.metadata.removedChoices.length,2);assert.equal(log.metadata.reason,'A reviewed safety reason for removing this mutual connection.');
  await as('x');await action({type:'connection',momentId:moment,userId:ids.y,chosen:true});await as('connectionViewer');assert.equal((await connections()).find(c=>c.momentId===moment).status,'pending');
 });
 await test('revocation suspension and inactive admin roles deny backend management access immediately',async()=>{
  await grant('circleAdmin',[]);await as('circleAdmin');await rejects(()=>circle(cid),/permission/);await rejects(()=>action({type:'circle-member-remove',circleId:cid,memberId:ids.x,reason:'A revoked administrator cannot remove a member.'}),/permission/);assert.equal((await sql('select name from storage.objects where name=$1',[currentAvatar])).length,0);
  await grant('connectionViewer',['view_connections'],false);await as('connectionViewer');await rejects(()=>connections(),/permission/);
  await as('owner');await action({type:'member-status',memberId:ids.safetyAdmin,status:'suspended',reason:'A management administrator suspension enforcement fixture.'});await as('safetyAdmin');await rejects(()=>connections(),/suspended/);await rejects(()=>action({type:'connection-remove',connectionId:firstChoice,reason:'A suspended administrator cannot remove connections.'}),/suspended/);await as('owner');await action({type:'member-status',memberId:ids.safetyAdmin,status:'active'});
 });
 await test('private helper bypasses remain revoked and future private fields cannot leak through new reads',async()=>{
  await as('x');for(const q of ['select public.irl_admin_connection_rows(null)','select public.irl_management_action(\'{}\'::jsonb)','select public.irl_action_before_management(\'{}\'::jsonb)','select public.irl_bootstrap_before_management(null)'])await rejects(()=>sql(q),/permission denied/);
  await db.exec('reset role');await sql("alter table public.circle_member_restrictions add column future_private_note text default 'SECRET_FUTURE_RESTRICTION_FIELD'");await grant('circleAdmin',['manage_circles']);await as('circleAdmin');assert.ok(!JSON.stringify(await circle(cid)).includes('SECRET_FUTURE_RESTRICTION_FIELD'));await rejects(()=>sql('select future_private_note from public.circle_member_restrictions'),/permission denied/);
  await as('owner');assert.ok(!JSON.stringify(await member()).includes('SECRET_PROJECT_'));assert.ok(!JSON.stringify(await connections()).includes('SECRET_PROJECT_'));assert.ok(!JSON.stringify(await circle(cid)).includes('SECRET_PROJECT_'));await rejects(()=>sql('select future_private from public.profiles'),/permission denied/);
 });
}
