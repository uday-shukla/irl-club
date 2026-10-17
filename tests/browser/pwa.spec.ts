import {test,expect} from '@playwright/test';
import {backendFixture} from './database-fixture';
test.use({serviceWorkers:'allow'});
test('production PWA keeps online navigation, provides offline fallback and caches no private API data',async({page,context})=>{
 const fixture=await backendFixture(page);try{
  await page.goto('/discover');await expect(page.getByRole('heading',{name:'Find your next Moment.'})).toBeVisible();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await page.reload();
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 await expect(page.getByRole('heading',{name:'Find your next Moment.'})).toBeVisible();
  const manifest=await (await page.request.get('/manifest.webmanifest')).json();expect(manifest.display).toBe('standalone');expect(manifest.icons).toHaveLength(2);
  const cached=await page.evaluate(async()=>{const paths:string[]=[];for(const name of await caches.keys())for(const key of await (await caches.open(name)).keys())paths.push(key.url);return paths;});expect(cached.some(url=>url.includes('/rest/')||url.includes('/auth/')||url.includes('/storage/v1/')||url.includes('supabase.co'))).toBe(false);
  await context.setOffline(true);await page.goto('/discover');await expect(page.getByRole('heading',{name:'A moment to reconnect.'})).toBeVisible();await expect(page.getByText(/registrations are never cached/)).toBeVisible();await context.setOffline(false);
 }finally{await context.setOffline(false);await fixture.close();}
});
