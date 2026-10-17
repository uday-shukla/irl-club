import {test,expect} from '@playwright/test';
import {mkdtemp,writeFile,unlink,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {backendFixture} from './database-fixture';

for(const account of ['owner','member'] as const)test(account+' uploads JPG, PNG and WebP after the original device file is removed',async({page})=>{
 test.setTimeout(90_000);
 const fixture=await backendFixture(page,account),directory=await mkdtemp(join(tmpdir(),'irl-profile-photo-'));
 try{
  await page.goto('/profile');await expect(page.getByRole('heading',{name:'A little more you.'})).toBeVisible();
  for(const [extension,mime] of [['jpg','image/jpeg'],['png','image/png'],['webp','image/webp']] as const){
   const bytes=await page.evaluate(async type=>{
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
    const context=canvas.getContext('2d')!;context.fillStyle='#459677';context.fillRect(0,0,128,128);context.fillStyle='#faf6ed';context.fillRect(24,24,80,80);
    const image=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Fixture image failed')),type));
    return [...new Uint8Array(await image.arrayBuffer())];
   },mime);
   const path=join(directory,'profile.'+extension);await writeFile(path,Buffer.from(bytes));
   await page.getByRole('button',{name:'Edit private profile'}).click();await page.locator('.profile-photo-details summary').click();
   await page.getByLabel('Upload profile photo').setInputFiles(path);
   await expect(page.getByRole('button',{name:'Upload photo',exact:true})).toBeEnabled();
   await expect(page.getByAltText('Selected photo preview')).toBeVisible();
   // This is a real disk-backed picker file. Its handle is now invalid, so a later
   // read of the original must fail; only the captured copy can finish the upload.
   await unlink(path);
   await page.getByRole('button',{name:'Upload photo',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Photo uploaded.'})).toBeVisible();
   await expect(page.getByAltText('Selected private profile photo')).toBeVisible();
   await page.getByRole('button',{name:'Save profile',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
   await fixture.db.exec('reset role');
   const profile=(await fixture.db.query<{avatar_path:string}>('select avatar_path from public.profiles where id=$1',[fixture.ids[account]])).rows[0];
   expect(profile.avatar_path).toMatch(new RegExp('^'+fixture.ids[account]+'/[^/]+[.]webp$'));
   const stored=fixture.objects.get('avatars/'+profile.avatar_path);expect(stored).toBeDefined();expect(stored!.subarray(0,4).toString()).toBe('RIFF');expect(stored!.subarray(8,12).toString()).toBe('WEBP');expect(stored!.length).toBeLessThan(3*1024*1024);
   await page.reload();await page.getByRole('button',{name:'Edit private profile'}).click();await page.locator('.profile-photo-details summary').click();
   await expect(page.getByAltText('Selected private profile photo')).toBeVisible();await expect(page.getByAltText('Selected private profile photo')).toHaveJSProperty('naturalWidth',128);
   await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).not.toBeVisible();
  }
 }finally{await fixture.close();await rm(directory,{recursive:true,force:true});}
});
