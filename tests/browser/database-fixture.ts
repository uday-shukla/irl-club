import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir} from 'node:fs/promises';
import type {Page,Request as BrowserRequest} from '@playwright/test';
import {storageFixtureSQL} from '../database/storage-operations.mjs';
import {createMediaGateway} from '../../supabase/functions/irl-media-gateway/index';
type Row=Record<string,unknown>;
// Isolated transport only: SQL and RLS are real, sessions and blob delivery are fixtures.
// This does not certify hosted Auth, Google, SMTP, Storage or PostgREST.
export async function backendFixture(page:Page,user:'owner'|'member'|'anon'='anon'){
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,metadata jsonb,primary key(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select on storage.objects to anon;grant select,insert,delete on storage.objects to authenticated;`);
 await db.exec(storageFixtureSQL);
 for(const f of (await readdir('supabase/migrations')).filter(f=>f!=='202610150001_auth_account_retention.sql').sort())await db.exec(await readFile('supabase/migrations/'+f,'utf8'));
 const ids={owner:'00000000-0000-4000-8000-000000000001',member:'00000000-0000-4000-8000-000000000002'};
 for(const [name,id] of Object.entries(ids))await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,now(),$3::jsonb)',[id,name+'@example.test',JSON.stringify({full_name:'Test '+name})]);
 await db.query('select public.irl_bootstrap_owner($1)',[ids.owner]);
 await db.exec(await readFile('supabase/migrations/202610150001_auth_account_retention.sql','utf8'));
 const actor=user==='anon'?'':ids[user];
 if(actor)await page.addInitScript(({id,name})=>{if(sessionStorage.getItem('irl-test-session-seeded'))return;sessionStorage.setItem('irl-test-session-seeded','1');const encode=(value:unknown)=>btoa(JSON.stringify(value)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');const token=encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:id,exp:Math.floor(Date.now()/1000)+7200,role:'authenticated'})+'.testfixture';localStorage.setItem('sb-irl-test-auth-token',JSON.stringify({access_token:token,refresh_token:'test-refresh',token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:{id,email:name+'@example.test',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString(),created_at:new Date().toISOString(),user_metadata:{full_name:'Test '+name},app_metadata:{provider:'email'}}}));},{id:actor,name:user});
 const authCalls:{path:string;email?:string;grant?:string}[]=[];const passwords=new Map([['owner@example.test','a-long-test-password'],['member@example.test','a-long-test-password']]);let signupId='',googleCancel=false;
 async function authUser(id:string){const row=(await db.query<{id:string;email:string;email_confirmed_at:string|null;raw_user_meta_data:Row}>('select * from auth.users where id=$1',[id])).rows[0];if(!row)throw new Error('Unknown isolated account');return {id:row.id,email:row.email,aud:'authenticated',role:'authenticated',email_confirmed_at:row.email_confirmed_at,confirmed_at:row.email_confirmed_at,created_at:new Date().toISOString(),user_metadata:row.raw_user_meta_data,app_metadata:{provider:'email',providers:['email']},identities:[{id:row.id,user_id:row.id,provider:'email',identity_data:{email:row.email}}]};}
 async function authSession(id:string){const access_token=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:id,exp:Math.floor(Date.now()/1000)+7200,role:'authenticated'})).toString('base64url')+'.testfixture';return {access_token,refresh_token:'fixture-refresh-'+id,token_type:'bearer',expires_in:7200,expires_at:Math.floor(Date.now()/1000)+7200,user:await authUser(id)};}
 const image=await readFile('public/images/city.webp'),objects=new Map<string,Buffer>(),tokens=new Map<string,{bucket:string;path:string;until:number}>();
 async function withActor<T>(id:string,operation:(tx:Parameters<Parameters<PGlite['transaction']>[0]>[0])=>Promise<T>,storageOperation=''){return db.transaction(async tx=>{await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[id]);await tx.query("select set_config('local.irl_fixture_operation',$1,true)",[storageOperation]);await tx.exec('set local role '+(id?'authenticated':'anon'));return operation(tx);});}
 async function actionAs(name:'owner'|'member',a:Record<string,unknown>){return withActor(ids[name],async tx=>(await tx.query<{result:Row}>('select public.irl_action($1::jsonb) as result',[JSON.stringify(a)])).rows[0].result);}
 const gatewayEnv:Record<string,string>={SUPABASE_URL:'https://irl-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_browser_fixture',SUPABASE_SECRET_KEY:'sb_secret_browser_fixture'};
 const gateway=createMediaGateway(name=>gatewayEnv[name],async(input,init={})=>{
  const u=new URL(String(input)),headers=new Headers(init.headers);let id='';const token=headers.get('authorization')?.replace(/^Bearer /i,'')??'';
  try{const claims=JSON.parse(Buffer.from(token.split('.')[1]??'','base64url').toString());if(token.endsWith('.testfixture')&&claims.exp>Date.now()/1000)id=claims.sub??'';}catch{}
  if(u.pathname==='/auth/v1/user')return id?Response.json(await authUser(id)):Response.json({code:'invalid_jwt'},{status:401});
  if(u.pathname==='/rest/v1/rpc/irl_authorize_media'){
   const body=JSON.parse(String(init.body));return Response.json(await withActor(id,async tx=>(await tx.query<{allowed:boolean}>('select public.irl_authorize_media($1,$2)as allowed',[body.p_bucket,body.p_path])).rows[0].allowed));
  }
  if(u.pathname.startsWith('/storage/v1/object/authenticated/')&&headers.get('apikey')===gatewayEnv.SUPABASE_SECRET_KEY){
   const key=u.pathname.slice('/storage/v1/object/authenticated/'.length),slash=key.indexOf('/'),bucket=key.slice(0,slash),name=key.slice(slash+1);
   const object=(await db.query<{name:string;metadata:Record<string,unknown>|null}>('select name,metadata from storage.objects where bucket_id=$1 and name=$2',[bucket,name])).rows[0];
   const mime=typeof object?.metadata?.mimetype==='string'?object.metadata.mimetype:/[.]png$/.test(name)?'image/png':/[.]jpe?g$/.test(name)?'image/jpeg':'image/webp';
   return object?new Response(new Uint8Array(objects.get(key)??image),{headers:{'Content-Type':mime}}):Response.json({code:'NoSuchKey'},{status:400});
  }
  return Response.json({code:'fixture_transport_error'},{status:503});
 });
 async function physicalUpload(req:BrowserRequest){
  const body=new Uint8Array(req.postDataBuffer()??[]),mime=req.headers()['content-type']??'';
  if(mime.startsWith('multipart/form-data')){
   const form=await new Request(req.url(),{method:'POST',headers:req.headers(),body}).formData();
   const file=[...form.values()].find((value):value is File=>typeof value!=='string');
   if(!file)throw new Error('Missing isolated upload file');
   return {bytes:Buffer.from(await file.arrayBuffer()),mime:file.type};
  }
  return {bytes:Buffer.from(body),mime};
 }
 await page.route('https://irl-test.supabase.co/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
  let requester='';try{const authorization=req.headers().authorization??'';const jwt=authorization.replace(/^Bearer /i,'');if(jwt.endsWith('.testfixture'))requester=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString()).sub??'';}catch{}
  if(path==='/functions/v1/irl-media-gateway'){
   const result=await gateway(new Request(url,{method,headers:req.headers(),...(method==='POST'?{body:new Uint8Array(req.postDataBuffer()??[])}: {})}));
   await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers.entries()),body:Buffer.from(await result.arrayBuffer())});return;
  }
  if(path.startsWith('/auth/')){
   const body=method==='GET'?{}:req.postDataJSON()??{};authCalls.push({path,email:body.email,grant:url.searchParams.get('grant_type')??undefined});
   try{
    if(path.endsWith('/authorize')){const callback=new URL(url.searchParams.get('redirect_to')??'http://localhost:4173/auth/callback');if(googleCancel)callback.searchParams.set('error_description','Google sign-in was cancelled.');else callback.searchParams.set('code','isolated-google-code');await route.fulfill({status:302,headers:{location:callback.href},body:''});return;}
    if(path.endsWith('/logout')){await route.fulfill({status:200,json:{}});return;}
    if(path.endsWith('/signup')){
     const existing=(await db.query<{id:string}>('select id from auth.users where email=$1',[body.email])).rows[0];
     if(existing){const user=await authUser(existing.id);await route.fulfill({status:200,json:{user:user.email_confirmed_at?{...user,identities:[]}:user}});return;}
     signupId=crypto.randomUUID();passwords.set(body.email,body.password);await db.query('insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values($1,$2,null,$3::jsonb)',[signupId,body.email,JSON.stringify(body.data??{})]);await route.fulfill({status:200,json:{user:await authUser(signupId)}});return;
    }
    if(path.endsWith('/resend')||path.endsWith('/recover')){await route.fulfill({status:200,json:{}});return;}
    if(path.endsWith('/verify')){
     const id=body.token_hash==='isolated-signup-token'?signupId:body.token_hash==='isolated-recovery-token'?ids.member:'';if(!id)throw new Error('Verification link expired');await db.query('update auth.users set email_confirmed_at=now() where id=$1',[id]);await route.fulfill({status:200,json:await authSession(id)});return;
    }
    if(path.endsWith('/token')){
     const grant=url.searchParams.get('grant_type');
     if(grant==='pkce'){await route.fulfill({status:200,json:await authSession(ids.member)});return;}
     if(grant==='refresh_token'){const id=String(body.refresh_token??'').replace('fixture-refresh-','');await route.fulfill({status:200,json:await authSession(id)});return;}
     const row=(await db.query<{id:string;email_confirmed_at:string|null}>('select id,email_confirmed_at from auth.users where email=$1',[body.email])).rows[0];if(!row||passwords.get(body.email)!==body.password){await route.fulfill({status:400,json:{code:'invalid_credentials',message:'Invalid login credentials'}});return;}
     if(!row.email_confirmed_at){await route.fulfill({status:400,json:{code:'email_not_confirmed',message:'Email not confirmed'}});return;}
     await route.fulfill({status:200,json:await authSession(row.id)});return;
    }
    if(path.endsWith('/user')){if(!requester)throw new Error('No authenticated session');const user=await authUser(requester);if(method==='PUT'&&body.password)passwords.set(user.email,body.password);await route.fulfill({status:200,json:user});return;}
    throw new Error('Unexpected isolated Auth endpoint');
   }catch(e){await route.fulfill({status:400,json:{message:(e as Error).message,code:'fixture_auth_error'}});return;}
  }
  if(method==='GET'&&path.startsWith('/storage/v1/object/sign/')){
   const token=tokens.get(url.searchParams.get('token')??'');const requested=path.slice('/storage/v1/object/sign/'.length);
   if(!token||token.until<Date.now()||requested!==token.bucket+'/'+token.path){await route.fulfill({status:403,json:{error:'Invalid signed token'}});return;}
   await route.fulfill({status:200,contentType:'image/webp',body:objects.get(requested)??image});return;
  }
  try{
   const uploadFile=method==='POST'&&/^\/storage\/v1\/object\/(moment-media|avatars)\/.+/.test(path)&&!path.includes('/sign/')?await physicalUpload(req):null;
   const storageOperation=path.startsWith('/storage/v1/object/sign/')?'storage.object.sign':method==='DELETE'?'storage.object.delete_many':method==='POST'&&path.startsWith('/storage/v1/object/')?'storage.object.upload':'';
   const result=await withActor(requester,async tx=>{
    if(path.startsWith('/rest/v1/rpc/')){
     const payload=req.postDataJSON()||{};
     if(path.endsWith('/irl_removed_content'))return (await tx.query<{result:Row}>('select public.irl_removed_content($1) as result',[payload.p_kind])).rows[0].result;
     if(path.endsWith('/irl_registration_history'))return (await tx.query<{result:Row}>('select public.irl_registration_history($1) as result',[payload.p_registration])).rows[0].result;
     if(path.endsWith('/irl_admin_member'))return (await tx.query<{result:Row}>('select public.irl_admin_member($1) as result',[payload.p_user])).rows[0].result;
     if(path.endsWith('/irl_admin_circle'))return (await tx.query<{result:Row}>('select public.irl_admin_circle($1) as result',[payload.p_circle])).rows[0].result;
     if(path.endsWith('/irl_admin_connections'))return (await tx.query<{result:Row}>('select public.irl_admin_connections() as result')).rows[0].result;
     if(path.endsWith('/irl_account_access'))return (await tx.query<{result:Row}>('select public.irl_account_access() as result')).rows[0].result;
     if(path.endsWith('/irl_suspension_request'))return (await tx.query<{result:Row}>('select public.irl_suspension_request($1,$2) as result',[payload.p_kind,payload.p_message])).rows[0].result;
     if(path.endsWith('/irl_bootstrap'))return (await tx.query<{result:Row}>('select public.irl_bootstrap($1) as result',[payload.p_city_id])).rows[0].result;
     if(path.endsWith('/irl_action'))return (await tx.query<{result:Row}>('select public.irl_action($1::jsonb) as result',[JSON.stringify(payload.p_action)])).rows[0].result;
     if(path.endsWith('/irl_peers'))return (await tx.query<{result:Row}>('select public.irl_peers($1) as result',[payload.p_moment])).rows[0].result;
    }
    const signing=path.match(/^\/storage\/v1\/object\/sign\/(moment-media|avatars)$/);
    if(signing&&method==='POST'){
     const payload=req.postDataJSON();const signed=[];
     for(const name of payload.paths as string[]){const allowed=(await tx.query('select name from storage.objects where bucket_id=$1 and name=$2',[signing[1],name])).rows.length>0;if(!allowed){signed.push({path:name,error:'Access denied',signedURL:''});continue;}const token=crypto.randomUUID();tokens.set(token,{bucket:signing[1],path:name,until:Date.now()+120_000});signed.push({path:name,error:null,signedURL:'/object/sign/'+signing[1]+'/'+name+'?token='+token});}
     return signed;
    }
    const upload=path.match(/^\/storage\/v1\/object\/(moment-media|avatars)\/(.+)$/);
    if(upload&&method==='POST'&&uploadFile){await tx.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3::jsonb)',[upload[1],upload[2],JSON.stringify({mimetype:uploadFile.mime,size:uploadFile.bytes.length})]);objects.set(upload[1]+'/'+upload[2],uploadFile.bytes);return {Key:upload[1]+'/'+upload[2]};}
    const removal=path.match(/^\/storage\/v1\/object\/(moment-media|avatars)$/);
    if(removal&&method==='DELETE'){const payload=req.postDataJSON();const removed=[];for(const name of payload.prefixes as string[]){const rows=(await tx.query<{name:string}>('delete from storage.objects where bucket_id=$1 and name=$2 returning name',[removal[1],name])).rows;for(const object of rows){objects.delete(removal[1]+'/'+object.name);removed.push(object);}}return removed;}
    throw new Error('Unexpected fixture endpoint: '+path);
   },storageOperation);
   await route.fulfill({status:200,json:result});
  }catch(e){const error=e as {code?:string;message:string};await route.fulfill({status:400,json:{code:error.code??'P0001',message:error.message}});}
 });
 return {db,ids,objects,authCalls,get signupId(){return signupId;},setGoogleCancellation(value:boolean){googleCancel=value;},actionAs,async publishedMoment(mode='instant'){
  const path=ids.owner+'/'+crypto.randomUUID()+'.webp';await db.query("insert into storage.objects(bucket_id,name) values('moment-media',$1)",[path]);objects.set('moment-media/'+path,image);
  const media=await actionAs('owner',{type:'register-media',media:{bucket:'moment-media',path,mime_type:'image/webp',size_bytes:image.length,alt:'Friends taking photos during an isolated UI test'}});
  const result=await actionAs('owner',{type:'save-moment',publish:true,moment:{title:'Riverside camera walk',slug:'riverside-camera-walk',description:'Take a slow walk and see your city through a different lens.',story:'This is an isolated browser test experience backed by the actual database functions, not production seed content.',category_id:'photography',city_id:'agra',approximate_area:'Tajganj',venue_name:'Test riverside meeting point',address:'Private test address for confirmed guests',starts_at:'2099-10-09T11:00:00Z',ends_at:'2099-10-09T13:00:00Z',capacity:2,price_minor:0,currency:'INR',minimum_age:null,maximum_age:null,registration_mode:mode,waitlist_enabled:true,what_you_do:['Walk and take photos'],what_to_expect:['A small group'],what_to_bring:['Water'],organizer:'IRL Club',images:[{media_id:media.entityId,kind:'cover',position:0}],questions:[]}});return String(result.entityId);
 },async close(){try{if(!page.isClosed())await page.unroute('https://irl-test.supabase.co/**');}finally{await db.close();}}};
}
