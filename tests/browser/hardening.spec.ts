import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {backendFixture} from './database-fixture';

test('unpublished bookings retain safe receipts and unavailable saves can be removed',async({page})=>{
 const fixture=await backendFixture(page,'member');try{
  const id=await fixture.publishedMoment();await fixture.actionAs('member',{type:'join',momentId:id,answers:{},accepted:true});await fixture.actionAs('member',{type:'save',ids:[id],saved:true});
  const moment=(await fixture.db.query<{data:Record<string,unknown>}>('select to_jsonb(m) as data from public.moments m where id=$1',[id])).rows[0].data;
  const images=(await fixture.db.query<{media_id:string;kind:string;position:number}>('select media_id,kind,position from public.moment_images where moment_id=$1',[id])).rows;
  await fixture.actionAs('owner',{type:'moment-status',momentId:id,status:'draft'});await fixture.actionAs('owner',{type:'save-moment',moment:{...moment,title:'SECRET DRAFT TITLE',address:'SECRET PRIVATE ADDRESS',images,questions:[]}});
  await page.goto('/my-moments');await expect(page.getByRole('heading',{name:'Riverside camera walk',exact:true})).toBeVisible();await expect(page.getByText(/currently unavailable/)).toBeVisible();await expect(page.getByText('SECRET DRAFT TITLE')).not.toBeVisible();await expect(page.getByText('SECRET PRIVATE ADDRESS')).not.toBeVisible();
  await page.goto('/saved');await expect(page.getByText('1 saved Moment is unavailable.')).toBeVisible();await page.getByRole('button',{name:'Remove unavailable saves'}).click();await expect(page.getByRole('heading',{name:'No saved Moments yet.'})).toBeVisible();
  await fixture.actionAs('owner',{type:'moment-status',momentId:id,status:'cancelled',reason:'The previously planned activity is cancelled.'});await page.goto('/my-moments');await page.getByRole('tab',{name:/Cancelled/}).click();await expect(page.locator('.ticket-cancelled')).toHaveText('CANCELLED');await expect(page.getByText('SECRET DRAFT TITLE')).not.toBeVisible();
 }finally{await fixture.close();}
});

test('device image upload and actual fixture blob deletion',async({page})=>{
 const fixture=await backendFixture(page,'owner');try{
  await page.goto('/admin/media');await expect(page.getByRole('heading',{name:'Let the images do the talking.'})).toBeVisible();
  await page.getByLabel('Upload Moment photo').setInputFiles('public/images/city.webp');await page.getByLabel('Describe the image for screen readers').fill('A city photograph selected from the computer');await page.getByRole('button',{name:'Upload photo',exact:true}).click();await expect(page.locator('.admin-media-grid > article')).toHaveCount(1);await expect(page.locator('.media-library-image img')).toBeVisible();
  await page.getByLabel('Upload Moment photo').setInputFiles('public/images/coffee.webp');await page.getByLabel('Describe the image for screen readers').fill('A second photograph to replace the cover');await page.getByRole('button',{name:'Upload photo',exact:true}).click();await expect(page.locator('.admin-media-grid > article')).toHaveCount(2);
  const library=(await fixture.db.query<{id:string;path:string}>('select id,path from public.media order by created_at')).rows;expect(fixture.objects.size).toBe(2);expect(library[0].path).not.toBe(library[1].path);
  await page.locator('.admin-media-grid > article').filter({has:page.getByRole('img',{name:'A city photograph selected from the computer',exact:true})}).getByRole('button',{name:'Delete',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Delete photo',exact:true}).click();await expect(page.locator('.admin-media-grid > article')).toHaveCount(1);expect(fixture.objects.size).toBe(1);expect((await fixture.db.query('select id from public.media where id=$1',[library[0].id])).rows).toHaveLength(0);
 }finally{await fixture.close();}
});

test('public pages, keyboard filter sheet and reduced motion meet automated accessibility checks',async({page})=>{
 test.setTimeout(120_000);const fixture=await backendFixture(page);try{
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'reduce'});
  for(const path of ['/','/discover','/auth/login','/auth/signup','/status/network','/missing-page']){await page.goto(path);await expect(page.locator('h1')).toBeVisible();if(path==='/discover')await expect(page.getByRole('combobox',{name:'Discovery city'})).toHaveValue('agra');const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(scan.violations,path).toEqual([]);}
  await page.goto('/discover');await page.getByRole('button',{name:'Filters',exact:true}).focus();await page.keyboard.press('Enter');await expect(page.getByRole('dialog')).toBeVisible();for(let i=0;i<20;i++){await page.keyboard.press('Tab');expect(await page.evaluate(()=>!!document.activeElement?.closest('[role="dialog"]'))).toBe(true);}await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(await page.evaluate(()=>getComputedStyle(document.querySelector('.page-transition')!).animationName)).toBe('none');
 }finally{await fixture.close();}
});

test('member pages, private profile and Moment dialog meet automated accessibility checks',async({page})=>{
 test.setTimeout(120_000);const fixture=await backendFixture(page,'member');try{
  await fixture.publishedMoment();await page.setViewportSize({width:375,height:812});await page.emulateMedia({reducedMotion:'reduce'});
  for(const path of ['/profile','/saved','/my-moments','/moments/riverside-camera-walk']){await page.goto(path);await expect(page.locator('h1')).toBeVisible();const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(scan.violations,path).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
  await page.locator('.detail-sticky').getByRole('button',{name:'Join this Moment',exact:true}).click();expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);await page.keyboard.press('Escape');
  await page.goto('/profile');await page.getByRole('button',{name:'Edit private profile'}).click();expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Edit private profile'})).toBeFocused();
 }finally{await fixture.close();}
});

test('owner workspace accessibility and narrow layouts preserve the visual system',async({page})=>{
 test.setTimeout(180_000);const fixture=await backendFixture(page,'owner');try{
  await page.setViewportSize({width:414,height:896});await page.emulateMedia({reducedMotion:'reduce'});
  for(const path of ['/admin','/admin/moments','/admin/moments/new','/admin/media','/admin/settings','/admin/admins','/admin/registrations','/admin/users','/admin/reports','/admin/circles','/admin/payments','/admin/audit-log']){await page.goto(path);await expect(page.locator('h1')).toBeVisible();const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(scan.violations,path).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 }finally{await fixture.close();}
});

test('RPC and gateway failures display honest retry and photo fallback states',async({page})=>{
 const fixture=await backendFixture(page);try{
  await fixture.publishedMoment();await page.route('**/rest/v1/rpc/irl_bootstrap',route=>route.fulfill({status:503,json:{code:'503',message:'Isolated network failure'}}));await page.goto('/discover');await expect(page.getByRole('heading',{name:'Let’s reconnect.'})).toBeVisible();await page.unroute('**/rest/v1/rpc/irl_bootstrap');await page.getByRole('button',{name:'Try again'}).click();await expect(page.getByRole('heading',{name:'Find your next Moment.'})).toBeVisible();
  await page.route('**/functions/v1/irl-media-gateway',route=>route.fulfill({status:503,json:{code:'MEDIA_UNAVAILABLE'}}));await page.reload();await expect(page.getByRole('button',{name:'Retry photos'})).toBeVisible();await expect(page.locator('.moment-card .image-fallback')).toBeVisible();await page.unroute('**/functions/v1/irl-media-gateway');await page.getByRole('button',{name:'Retry photos'}).click();await expect(page.locator('.moment-card img')).toBeVisible();
 }finally{await fixture.close();}
});

test('cover replacement, gallery ordering and referenced-photo deletion use real SQL',async({page})=>{
 const fixture=await backendFixture(page,'owner');try{
  const id=await fixture.publishedMoment();await page.goto('/admin/media');
  for(const [file,alt] of [['public/images/coffee.webp','Replacement coffee cover photograph'],['public/images/forest.webp','First forest gallery photograph']]){await page.getByLabel('Upload Moment photo').setInputFiles(file);await page.getByLabel('Describe the image for screen readers').fill(alt);await page.getByRole('button',{name:'Upload photo',exact:true}).click();await expect(page.getByRole('img',{name:alt,exact:true})).toBeVisible();}
  await page.goto('/admin/moments/'+id+'/edit');const pickers=page.locator('.editor-aside .media-picker');await pickers.nth(0).getByRole('button',{name:'Choose Replacement coffee cover photograph',exact:true}).click();await pickers.nth(1).getByRole('button',{name:'Choose First forest gallery photograph',exact:true}).click();await pickers.nth(1).getByRole('button',{name:'Choose Friends taking photos during an isolated UI test',exact:true}).click();await page.getByRole('button',{name:'Move gallery photo 2 up'}).click();await page.getByRole('button',{name:'Save changes',exact:true}).click();
  await expect.poll(async()=>{const images=(await fixture.db.query<{kind:string;position:number;alt:string}>('select i.kind,i.position,a.alt from public.moment_images i join public.media a on a.id=i.media_id where i.moment_id=$1 order by i.kind,i.position',[id])).rows;return images.map(i=>i.kind+':'+i.alt);}).toEqual(['cover:Replacement coffee cover photograph','gallery:Friends taking photos during an isolated UI test','gallery:First forest gallery photograph']);
  await page.goto('/admin/media');await page.locator('.admin-media-grid > article').filter({has:page.getByRole('img',{name:'First forest gallery photograph',exact:true})}).getByRole('button',{name:'Delete',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Delete photo',exact:true}).click();await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Replace or remove');await page.getByRole('button',{name:'Go back',exact:true}).click();
 }finally{await fixture.close();}
});
