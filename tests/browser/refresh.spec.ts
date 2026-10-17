import {test,expect,type BrowserContextOptions} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {backendFixture} from './database-fixture';

type Account='owner'|'member'|'anon';
type RouteCheck={pattern:string;path:string;heading:string|RegExp;destination?:string};
function routeChecks(account:Account,momentId:string,circleId:string,memberId:string):RouteCheck[]{
 const checks:RouteCheck[]=[
  {pattern:'/',path:'/',heading:'Your next favorite memory starts here.'},
  {pattern:'/discover',path:'/discover?category=photography',heading:'Find your next Moment.'},
  {pattern:'/moments/:slug',path:'/moments/riverside-camera-walk?refresh=1#about',heading:'Riverside camera walk'},
  {pattern:'/circles',path:'/circles?refresh=1',heading:'Find your kind of people.'},
  {pattern:'/circles/:id',path:'/circles/'+circleId+'?refresh=1',heading:'Refresh route Circle'},
  {pattern:'/status/:kind',path:'/status/network?refresh=1',heading:'Let’s reconnect.'},
  {pattern:'*',path:'/unlisted-refresh-route?refresh=1',heading:'A little off the map.'},
 ];
 const member:RouteCheck[]=[
  {pattern:'/saved',path:'/saved?refresh=1',heading:account==='anon'?'Keep a good plan close.':/Keep a little possibility/},
  {pattern:'/my-moments',path:'/my-moments?refresh=1',heading:account==='anon'?'Your next chapter.':/Your calendar/},
  {pattern:'/profile',path:'/profile?refresh=1',heading:account==='anon'?'Your corner of the club.':'A little more you.'},
  {pattern:'/notifications',path:'/notifications?refresh=1',heading:account==='anon'?'Good news from the club.':'A little good news.'},
  {pattern:'/connections',path:'/connections?refresh=1',heading:account==='anon'?'Make room for real life.':'A familiar face. A mutual yes.'},
  {pattern:'/settings',path:'/settings',destination:'/profile',heading:account==='anon'?'Your corner of the club.':'A little more you.'},
 ];
 checks.push(...member);
 if(account==='owner')checks.push(
  {pattern:'/admin',path:'/admin?refresh=1',heading:'Make room for real life.'},
  {pattern:'/admin/moments',path:'/admin/moments?status=published',heading:'Good plans, thoughtfully hosted.'},
  {pattern:'/admin/moments/new',path:'/admin/moments/new?refresh=1',heading:'Create a Moment.'},
  {pattern:'/admin/moments/:id/edit',path:'/admin/moments/'+momentId+'/edit?refresh=1',heading:'Riverside camera walk'},
  {pattern:'/admin/moments/:id/guests',path:'/admin/moments/'+momentId+'/guests?refresh=1',heading:'A thoughtful guest list.'},
  {pattern:'/admin/registrations',path:'/admin/registrations?refresh=1',heading:'A thoughtful guest list.'},
  {pattern:'/admin/users',path:'/admin/users?refresh=1',heading:'People, thoughtfully cared for.'},
  {pattern:'/admin/users/:id',path:'/admin/users/'+memberId+'?refresh=1',heading:'Test member'},
  {pattern:'/admin/circles',path:'/admin/circles?refresh=1',heading:'Make a good thing a regular thing.'},
  {pattern:'/admin/circles/:id',path:'/admin/circles/'+circleId+'?refresh=1',heading:'Refresh route Circle'},
  {pattern:'/admin/connections',path:'/admin/connections?refresh=1',heading:'Connections, with clear consent.'},
  {pattern:'/admin/reports',path:'/admin/reports?refresh=1',heading:'Trust starts with listening.'},
  {pattern:'/admin/media',path:'/admin/media?refresh=1',heading:'Let the images do the talking.'},
  {pattern:'/admin/settings',path:'/admin/settings?refresh=1',heading:'Your club. Your direction.'},
  {pattern:'/admin/admins',path:'/admin/admins?refresh=1',heading:'A trusted team. Clear boundaries.'},
  {pattern:'/admin/audit-log',path:'/admin/audit-log?refresh=1',heading:'A clear record of care.'},
  {pattern:'/admin/payments',path:'/admin/payments?refresh=1',heading:'A free pilot. A clear foundation.'},
  {pattern:'/admin/*',path:'/admin/unlisted-refresh-route?refresh=1',heading:'A little off the map.'},
 );
 else{
  const heading=account==='anon'?'Make room for real life.':'This one needs an introduction.';
  checks.push({pattern:'/admin',path:'/admin?refresh=1',heading},{pattern:'/admin/moments',path:'/admin/moments?refresh=1',heading},{pattern:'/admin/users/:id',path:'/admin/users/'+memberId+'?refresh=1',heading});
 }
 if(account==='anon')checks.push(
  {pattern:'/auth/login',path:'/auth/login?next=%2Fsaved',heading:'Good to see you.'},
  {pattern:'/auth/signup',path:'/auth/signup?next=%2Fprofile',heading:'Make room for real life.'},
  {pattern:'/auth/forgot-password',path:'/auth/forgot-password?next=%2Fprofile',heading:'Let’s get you back in.'},
  {pattern:'/auth/reset-password',path:'/auth/reset-password',heading:'A fresh start.'},
  {pattern:'/auth/verify',path:'/auth/verify?next=%2Fprofile',heading:'A quick hello.'},
  {pattern:'/auth/callback',path:'/auth/callback?error_description=Invalid%20test%20link',heading:'Let’s try that again.'},
 );
 return checks;
}

test('every configured route has refresh coverage and direct HTTP loads retain the requested URL',async({request})=>{
 test.setTimeout(120_000);
 const app=await readFile('src/App.tsx','utf8'),admin=await readFile('src/pages/AdminWorkspace.tsx','utf8');
 const expected=new Set([...app.matchAll(/<Route path="([^"]+)"/g)].map(match=>match[1]==='/admin/*'?'/admin':match[1]));
 for(const match of admin.matchAll(/<Route path="([^"]+)"/g))expected.add('/admin/'+match[1]);
 const covered=new Set(['owner','member','anon'].flatMap(account=>routeChecks(account as Account,'moment','circle','member').map(check=>check.pattern)));
 expect([...expected].sort()).toEqual([...covered].sort());
 const paths=[...expected].sort().map(pattern=>pattern==='*'?'/unlisted-refresh-route':pattern.replaceAll(':id','00000000-0000-4000-8000-000000000002').replace(':slug','route-refresh-control').replace(':kind','network').replace('*','unlisted-refresh-route'));
 paths.push('/discover?category=photography&time=morning','/saved?view=all','/auth/callback?next=%2Fauth%2Freset-password&code=synthetic-route-control');
 const agents={
  desktop:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36',
  android:'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Mobile Safari/537.36',
  iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
 };
 for(const [agent,userAgent]of Object.entries(agents))for(const path of paths){
  const response=await request.get(path,{maxRedirects:0,headers:{'User-Agent':userAgent,'Sec-Fetch-Mode':'navigate'}});
  expect(response.status(),agent+' '+path).toBe(200);expect(response.headers().location,agent+' '+path).toBeUndefined();expect(await response.text()).toContain('id="root"');
  if(process.env.IRL_PAGES_RUNTIME==='1')expect(response.headers()['x-content-type-options']).toBe('nosniff');
 }
 await test.info().attach('http-refresh-coverage.json',{body:JSON.stringify({registeredRoutes:expected.size,paths,userAgents:Object.keys(agents),httpChecks:paths.length*Object.keys(agents).length}),contentType:'application/json'});
});

const devices:{name:string;options:BrowserContextOptions}[]=[
 {name:'desktop',options:{viewport:{width:1440,height:900},isMobile:false,hasTouch:false,deviceScaleFactor:1}},
 {name:'phone',options:{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}},
];
for(const device of devices)test.describe(device.name,()=>{
 test.use({...device.options,serviceWorkers:'allow'});
 for(const account of ['owner','member','anon'] as const)test(account+' retains all applicable page URLs through refresh with an active service worker',async({page})=>{
  test.setTimeout(240_000);const fixture=await backendFixture(page,account);const pageErrors:string[]=[];page.on('pageerror',error=>pageErrors.push(error.message));
  try{
   const momentId=await fixture.publishedMoment();
   const circle=await fixture.actionAs('owner',{type:'save-circle',circle:{name:'Refresh route Circle',description:'An isolated route-refresh check, never production content.',category_id:'photography',city_id:'agra',organizer:'IRL test host',status:'active'}});
   // Public Circle visibility requires an associated public Moment. Keep that
   // real prerequisite in the isolated fixture rather than bypassing its RLS.
   await fixture.db.query('update public.moments set circle_id=$1 where id=$2',[circle.entityId,momentId]);
   const checks=routeChecks(account,momentId,String(circle.entityId),fixture.ids.member);
   for(const check of checks)await test.step(check.path,async()=>{
    await page.goto(check.path);await expect(page.getByRole('heading',{name:check.heading,exact:true})).toBeVisible();
    const expected=new URL(check.destination??check.path,page.url()).href;
    await expect(page).toHaveURL(expected);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await page.reload();
    await expect(page.getByRole('heading',{name:check.heading,exact:true})).toBeVisible();await expect(page).toHaveURL(expected);
    expect(await page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
   });
   expect(pageErrors).toEqual([]);
   await test.info().attach('refresh-coverage.json',{body:JSON.stringify({device:device.name,account,paths:checks.map(check=>check.path),reloads:checks.length}),contentType:'application/json'});
  }finally{await fixture.close();}
 });
});
