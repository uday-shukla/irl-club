import {test,expect,type Page} from '@playwright/test';
import {backendFixture} from './database-fixture';

async function settleVisuals(page:Page){
 await page.evaluate(async()=>{
  await document.fonts.ready;
  await Promise.all(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime??Infinity)).map(a=>a.finished.catch(()=>{})));
 });
}


test('empty production-style database, navigation, filters and 320–1920px layouts',async({page})=>{
 test.setTimeout(120_000);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));const fixture=await backendFixture(page);
 try{for(const width of [320,360,375,390,414,430,480,549,550,767,768,1024,1280,1440,1920]){
  await page.setViewportSize({width,height:900});await page.goto('/');await expect(page.getByRole('heading',{name:'Your next favorite memory starts here.'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);if(width===390||width===1440){await settleVisuals(page);await page.screenshot({path:`test-results/home-${width}.png`});}
  await page.goto('/discover');await expect(page.getByRole('heading',{name:'Find your next Moment.'})).toBeVisible();await expect(page.getByText('Good plans are taking shape.')).toBeVisible();
  await page.getByRole('button',{name:'Filters',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('combobox',{name:'Time',exact:true}).selectOption('morning');await page.getByRole('button',{name:'Show 0 Moments'}).click();await expect(page).toHaveURL(/time=morning/);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await page.goto('/saved');await expect(page).toHaveURL(/\/saved$/);await expect(page.getByRole('heading',{name:'Keep a good plan close.'})).toBeVisible();await expect(page.locator('.gate-actions').getByRole('button',{name:'Log in',exact:true})).toBeVisible();await expect(page.locator('.gate-actions').getByRole('button',{name:'Create account',exact:true})).toBeVisible();await page.goto('/a-missing-page');await expect(page.getByRole('heading',{name:'A little off the map.'})).toBeVisible();expect(errors).toEqual([]);
 }finally{await fixture.close();}
});

test('owner creates an actual draft, questions, settings and safeguards unsaved edits',async({page})=>{
 const fixture=await backendFixture(page,'owner');try{
  await page.goto('/admin');await expect(page.getByRole('heading',{name:'Make room for real life.'})).toBeVisible();await expect(page.getByText('OWNER WORKSPACE')).toBeVisible();
  await page.getByRole('link',{name:'Create a Moment',exact:true}).click();await page.getByLabel('Moment title',{exact:true}).fill('Sunday photo walk');await page.getByLabel('URL slug',{exact:true}).fill('sunday-photo-walk');await page.getByLabel(/Starts ·/).fill('2099-10-09T16:00');await page.getByLabel(/Ends ·/).fill('2099-10-09T18:00');await page.getByLabel('Minimum age · optional',{exact:true}).fill('18');await page.getByRole('button',{name:'Add question',exact:true}).click();await page.getByLabel('Question',{exact:true}).fill('What brings you here?');
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await expect(page).toHaveURL(/\/admin\/moments\/[^/]+\/edit/);await expect(page.getByLabel('Moment title',{exact:true})).toHaveValue('Sunday photo walk');
  await page.getByLabel('Moment title',{exact:true}).fill('An unsaved idea');await page.getByRole('link',{name:'Back to Moments',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:'Stay here'}).click();
  await page.getByRole('button',{name:'Review & publish'}).click();await expect(page.getByRole('dialog')).toBeVisible();await page.getByRole('button',{name:/Publish.*Moment/i}).click();await expect(page.getByRole('alert')).toContainText(/description|cover|venue|address/i);await page.keyboard.press('Escape');
  await page.setViewportSize({width:320,height:780});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'test-results/admin-mobile.png',fullPage:true});
 }finally{await fixture.close();}
});

test('member cannot enter the owner workspace and can save a private profile in real SQL',async({page})=>{
 const fixture=await backendFixture(page,'member');try{
  await page.goto('/admin');await expect(page.getByRole('heading',{name:'This one needs an introduction.'})).toBeVisible();await page.goto('/profile');await expect(page.getByRole('heading',{name:'A little more you.'})).toBeVisible();await page.getByRole('button',{name:'Edit private profile'}).click();await page.getByLabel('Your name',{exact:true}).fill('Asha');await page.getByLabel(/Date of birth/).fill('1995-06-10');await page.getByRole('button',{name:'Save profile',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page.getByRole('heading',{name:'Asha',exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:'Asha',exact:true})).toBeVisible();await expect(page.getByText('1995-06-10')).not.toBeVisible();
 }finally{await fixture.close();}
});

test('member save, actual registration, private address, My Moments and cancellation',async({page})=>{
 const fixture=await backendFixture(page,'member');try{
  const id=await fixture.publishedMoment();await page.setViewportSize({width:390,height:844});await page.goto('/moments/riverside-camera-walk');await expect(page.getByRole('heading',{name:'Riverside camera walk',exact:true})).toBeVisible();await expect(page.getByText('Private test address for confirmed guests')).not.toBeVisible();for(const section of await page.locator('.moment-story .reveal, .detail-body .reveal, .detail-grid .reveal, .detail-content .reveal').all())await section.scrollIntoViewIfNeeded();await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await settleVisuals(page);await page.screenshot({path:'test-results/moment-mobile.png'});await page.getByRole('button',{name:'Save Moment',exact:true}).click();await expect(page.getByRole('button',{name:'Unsave Moment',exact:true})).toBeVisible();
  await page.locator('.detail-sticky').getByRole('button',{name:'Join this Moment',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('checkbox').check();await dialog.getByRole('button',{name:'Join this Moment',exact:true}).click();await expect(dialog.getByText('A good plan, on your calendar.')).toBeVisible();await dialog.getByRole('link',{name:'See My Moments'}).click();await expect(page.locator('.plan-check-in strong')).toHaveText(/^IRL-/);await expect(page.getByText('Private test address for confirmed guests')).toBeVisible();
  await page.getByRole('button',{name:'Cancel registration',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Cancel registration',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await page.getByRole('tab',{name:/Cancelled/}).click();await expect(page.locator('.ticket-cancelled')).toHaveText('CANCELLED');await fixture.db.exec('reset role');expect((await fixture.db.query<{status:string}>('select status from public.registrations where moment_id=$1',[id])).rows[0].status).toBe('cancelled');
 }finally{await fixture.close();}
});

test('owner publishes a complete Moment from the phone editor and public readers get only public details',async({page})=>{
 const fixture=await backendFixture(page,'owner');try{
  await fixture.publishedMoment();await page.setViewportSize({width:390,height:844});await page.goto('/admin/moments/new');
  await page.getByLabel('Moment title',{exact:true}).fill('A small Saturday plan');await page.getByLabel('URL slug',{exact:true}).fill('a-small-saturday-plan');await expect(page.getByLabel('URL slug',{exact:true})).toHaveValue('a-small-saturday-plan');await page.getByLabel('A concise description',{exact:true}).fill('A relaxed city walk with a small group and a shared cup of chai.');await page.getByLabel('The story / what it feels like',{exact:true}).fill('An isolated test of the actual host editor and server publication flow.');await page.getByLabel('Approximate area',{exact:true}).fill('Tajganj');await page.getByLabel('Venue name',{exact:true}).fill('Test city gate');await page.getByLabel('Exact address · only confirmed guests and authorized hosts see this',{exact:true}).fill('Private isolated test meeting address');await page.getByLabel(/Starts ·/).fill('2099-10-10T08:00');await page.getByLabel(/Ends ·/).fill('2099-10-10T09:30');
  await page.locator('.editor-aside .media-picker').nth(0).getByRole('button',{name:'Choose Friends taking photos during an isolated UI test',exact:true}).click();await page.getByRole('button',{name:'Add question',exact:true}).click();await page.getByLabel('Question',{exact:true}).fill('What would you like to notice on the walk?');await page.getByRole('checkbox',{name:'Required question',exact:true}).check();await page.getByRole('button',{name:'Review & publish',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Publish Moment',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await expect(page).toHaveURL(/\/admin\/moments\/[^/]+\/edit$/);
  const record=(await fixture.db.query<{id:string;status:string}>('select id,status from public.moments where slug=$1',['a-small-saturday-plan'])).rows[0];expect(record.status).toBe('published');expect((await fixture.db.query("select id from public.admin_activity_log where action='moment_published' and entity_id=$1",[record.id])).rows).toHaveLength(1);expect((await fixture.db.query('select id from public.moment_questions where moment_id=$1',[record.id])).rows).toHaveLength(1);
  await page.goto('/profile');await page.getByRole('button',{name:/^Log out/}).click();await page.goto('/moments/a-small-saturday-plan');await expect(page.getByRole('heading',{name:'A small Saturday plan',exact:true})).toBeVisible();await expect(page.getByText('Private isolated test meeting address',{exact:true})).not.toBeVisible();await expect(page.locator('.detail-hero-image img')).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await fixture.close();}
});
