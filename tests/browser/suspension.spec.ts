import {test,expect} from '@playwright/test';
import {backendFixture} from './database-fixture';

test('existing session loses normal pages, private appeals stay suspended, and restoration keeps its registration',async({page})=>{
 const fixture=await backendFixture(page,'member');try{
  const momentId=await fixture.publishedMoment();const joined=await fixture.actionAs('member',{type:'join',momentId,answers:{},accepted:true});
  await page.setViewportSize({width:390,height:844});await page.goto('/profile');await expect(page.getByRole('button',{name:/^Log out/})).toBeVisible();
  await fixture.actionAs('owner',{type:'member-status',memberId:fixture.ids.member,status:'suspended',reason:'This test suspension needs a private review.'});
  await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();await expect(page.getByText('This test suspension needs a private review.')).toBeVisible();await expect(page.locator('.navigation')).toHaveCount(0);await expect(page.getByRole('button',{name:/^Log out/})).toHaveCount(0);
  for(const path of ['/discover','/profile','/saved','/circles','/connections','/admin']){await page.goto(path);await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();await expect(page.locator('.navigation')).toHaveCount(0);}
  const blocked=await page.evaluate(async()=>{const session=JSON.parse(localStorage.getItem('sb-irl-test-auth-token')!);const response=await fetch('https://irl-test.supabase.co/rest/v1/rpc/irl_action',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({p_action:{type:'save',ids:[],saved:true}})});return {status:response.status,body:await response.json()};});expect(blocked.status).toBe(400);expect(blocked.body.message).toContain('suspended');
  await page.getByRole('button',{name:/Appeal suspension/}).click();await page.getByLabel('What would you like the team to review?').fill('Please review this isolated account suspension.');await page.getByRole('button',{name:'Submit appeal'}).click();await expect(page.getByText('Please review this isolated account suspension.')).toBeVisible();await expect(page.getByRole('button',{name:/Appeal suspension/})).toBeDisabled();await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();
  await page.getByRole('button',{name:'Contact Support'}).click();await page.getByLabel('How can the team help?').fill('Please explain how to contact the moderation team.');await page.getByRole('button',{name:'Send support request'}).click();await expect(page.getByText('Please explain how to contact the moderation team.')).toBeVisible();
  const report=(await fixture.db.query<{id:string}>('select id from public.reports where reporter_id=$1 order by created_at limit 1',[fixture.ids.member])).rows[0];await fixture.actionAs('owner',{type:'report-status',reportId:report.id,status:'resolved',resolution:'We have reviewed your request and will restore access.'});await expect(page.getByText('Team response: We have reviewed your request and will restore access.')).toBeVisible();await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();
  const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));expect(size.scroll).toBeLessThanOrEqual(size.width);await page.screenshot({path:'test-results/suspension-mobile.png',fullPage:true});
  await fixture.actionAs('owner',{type:'member-status',memberId:fixture.ids.member,status:'active'});await page.goto('/my-moments');await expect(page.locator('.plan-ticket')).toBeVisible();expect((await fixture.db.query<{id:string}>('select id from public.registrations where user_id=$1',[fixture.ids.member])).rows[0].id).toBe((joined.registration as {id:string}).id);await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toHaveCount(0);
 }finally{await fixture.close();}
});

test('fresh login of a suspended account shows the access screen and can sign out safely',async({page})=>{
 const fixture=await backendFixture(page);try{
  await fixture.publishedMoment();await fixture.actionAs('owner',{type:'member-status',memberId:fixture.ids.member,status:'suspended',reason:'A suspended account logging in with a fresh session.'});
  await page.setViewportSize({width:1440,height:1000});await page.goto('/');await expect(page.locator('.nav-auth').getByRole('button',{name:'Log in',exact:true})).toBeVisible();await expect(page.locator('.nav-auth').getByRole('button',{name:'Create account',exact:true})).toBeVisible();
  await page.locator('.nav-auth').getByRole('button',{name:'Log in',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel('Email',{exact:true}).fill('member@example.test');await dialog.getByLabel('Password',{exact:true}).fill('a-long-test-password');await dialog.getByRole('button',{name:'Log in',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();await expect(page.locator('.navigation')).toHaveCount(0);await page.reload();await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();await page.screenshot({path:'test-results/suspension-desktop.png',fullPage:true});
  await page.getByRole('button',{name:'Sign out'}).click();await expect(page.locator('.nav-auth').getByRole('button',{name:'Log in',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toHaveCount(0);
 }finally{await fixture.close();}
});

test('account-status transport failure closes normal app access until a successful retry',async({page})=>{
 const fixture=await backendFixture(page,'member');try{
  await fixture.publishedMoment();await page.goto('/discover');await expect(page.getByRole('link',{name:'Explore Riverside camera walk',exact:true})).toBeVisible();
  await page.route('https://irl-test.supabase.co/rest/v1/rpc/irl_account_access',route=>route.fulfill({status:503,json:{message:'Isolated status service failure'}}));
  await expect(page.getByRole('heading',{name:'Let’s check your access.'})).toBeVisible();await expect(page.getByRole('link',{name:'Explore Riverside camera walk',exact:true})).toHaveCount(0);
  await page.unroute('https://irl-test.supabase.co/rest/v1/rpc/irl_account_access');await page.getByRole('button',{name:'Retry access check'}).click();await expect(page.getByRole('link',{name:'Explore Riverside camera walk',exact:true})).toBeVisible();
 }finally{await fixture.close();}
});

test('owner reviews a labeled appeal in the existing Reports workspace and restores through Members',async({page})=>{
 const fixture=await backendFixture(page,'owner');try{
  await fixture.actionAs('owner',{type:'member-status',memberId:fixture.ids.member,status:'suspended',reason:'An owner-workspace moderation workflow test.'});
  const submitted=await fixture.db.transaction(async tx=>{await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[fixture.ids.member]);await tx.exec('set local role authenticated');return (await tx.query<{result:{requestId:string}}>("select public.irl_suspension_request('appeal','Please review my suspended test account privately.') as result")).rows[0].result;});
  await page.setViewportSize({width:1440,height:1000});await page.goto('/admin/reports');const report=page.locator('.admin-report-list .admin-panel').filter({has:page.getByRole('heading',{name:'Suspension appeal',exact:true})});await expect(report).toContainText('Please review my suspended test account privately.');await report.getByRole('button',{name:'Resolve',exact:true}).click();await page.getByLabel('Resolution note',{exact:true}).fill('Your appeal was reviewed and access will be restored.');await page.getByRole('dialog').getByRole('button',{name:'Resolve report',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await fixture.db.query<{status:string}>('select status from public.reports where id=$1',[submitted.requestId])).rows[0].status).toBe('resolved');
  await page.goto('/admin/users');const member=page.locator('.member-row').filter({has:page.getByRole('heading',{name:'Test member',exact:true})});await member.getByRole('button',{name:'Restore access',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Restore access',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await expect(member.locator('.admin-status')).toHaveText('active');
  expect((await fixture.db.query<{status:string}>('select status from public.profiles where id=$1',[fixture.ids.member])).rows[0].status).toBe('active');
 }finally{await fixture.close();}
});

test('suspension preserves password recovery without reopening club access',async({page})=>{
 const fixture=await backendFixture(page);try{
  await fixture.actionAs('owner',{type:'member-status',memberId:fixture.ids.member,status:'suspended',reason:'Password recovery must not restore platform access.'});
  await page.goto('/auth/forgot-password');await page.getByLabel('Email',{exact:true}).fill('member@example.test');await page.getByRole('button',{name:'Send reset link'}).click();await expect(page.getByRole('status')).toContainText('If there’s an account');
  await page.goto('/auth/callback?token_hash=isolated-recovery-token&type=recovery');await expect(page).toHaveURL(/\/auth\/reset-password$/);await page.getByLabel('Password',{exact:true}).fill('updated-suspended-test-password');await page.getByLabel('Confirm password',{exact:true}).fill('updated-suspended-test-password');await page.getByRole('button',{name:'Update password'}).click();await expect(page.getByRole('status')).toContainText('Your password is updated');
  await page.getByRole('link',{name:'Back to your plans'}).click();await expect(page.getByRole('heading',{name:'Your account is suspended.'})).toBeVisible();await expect(page.locator('.navigation')).toHaveCount(0);
  expect((await fixture.db.query<{status:string}>('select status from public.profiles where id=$1',[fixture.ids.member])).rows[0].status).toBe('suspended');
 }finally{await fixture.close();}
});
