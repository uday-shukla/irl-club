import {projectUrl,publicKey,requireSupabase} from './supabase';
function validateImageInput(file:File){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Choose a JPEG, PNG, or WebP image. SVG and GIF files are not accepted.');
 if(file.size>5*1024*1024||file.size<20)throw new Error('Choose an image smaller than 5 MB.');
}
export function captureImageFile(file:File):Promise<File>{
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();let name:string,type:string,lastModified:number,size:number;
  const unreadable=()=>new Error('This photo could not be read from your device. Download a fresh local copy, then choose it again.');
  reader.onerror=()=>reject(unreadable());reader.onabort=()=>reject(unreadable());
  reader.onload=()=>{
   if(!(reader.result instanceof ArrayBuffer)||reader.result.byteLength!==size){reject(unreadable());return;}
   resolve(new File([reader.result],name,{type,lastModified}));
  };
  try{
   // Start in the picker event, before resetting it or waiting on any other work.
   // Later previews and uploads use this in-memory copy, not a stale device handle.
   reader.readAsArrayBuffer(file);
   validateImageInput(file);name=file.name;type=file.type;lastModified=file.lastModified;size=file.size;
  }catch(error){
   reader.onload=reader.onerror=reader.onabort=null;
   if(reader.readyState===FileReader.LOADING)reader.abort();
   reject(error instanceof DOMException?unreadable():error);
  }
 });
}
export async function prepareImage(file:File,avatar=false){
 validateImageInput(file);
 const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());const png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71;const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';if(!(file.type==='image/png'&&png||file.type==='image/jpeg'&&jpg||file.type==='image/webp'&&webp))throw new Error('This file does not contain a supported image.');
 const bitmap=await createImageBitmap(file);if(bitmap.width<100||bitmap.height<100||bitmap.width*bitmap.height>40_000_000){bitmap.close();throw new Error('Use an image at least 100 × 100 pixels and smaller than 40 megapixels.');}
 const max=avatar?720:1920;const ratio=Math.min(1,max/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*ratio);canvas.height=Math.round(bitmap.height*ratio);canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 // Re-encoding also removes camera EXIF/GPS metadata.
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('The image could not be prepared.')),'image/webp',.87));
 if(blob.size>(avatar?3:5)*1024*1024)throw new Error('The prepared image is still too large. Try a smaller photo.');return blob;
}
export async function uploadImage(file:File,bucket:'moment-media'|'avatars',onProgress:(n:number)=>void){
 const client=requireSupabase();const {data,error}=await client.auth.getSession();if(error||!data.session)throw new Error('Sign in again before uploading.');const blob=await prepareImage(file,bucket==='avatars');const path=data.session.user.id+'/'+crypto.randomUUID()+'.webp';
 try{await new Promise<void>((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',projectUrl+'/storage/v1/object/'+bucket+'/'+path);xhr.setRequestHeader('apikey',publicKey);xhr.setRequestHeader('Authorization','Bearer '+data.session!.access_token);xhr.setRequestHeader('Content-Type','image/webp');xhr.setRequestHeader('x-upsert','false');xhr.setRequestHeader('cache-control','max-age=60');xhr.timeout=120000;xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(Math.round(e.loaded/e.total*100));};xhr.onerror=()=>reject(new Error('Upload interrupted. Check your connection and retry.'));xhr.ontimeout=()=>reject(new Error('Upload timed out. Retry with a smaller image.'));xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error(xhr.status===403?'You do not have permission to upload this image.':'The storage service could not accept this image. Check your bucket configuration.'));xhr.send(blob);});}catch(e){let cleanup='';try{const {error}=await client.storage.from(bucket).remove([path]);if(error)cleanup=' Ask the owner to check for an unused upload in Storage.';}catch{cleanup=' Ask the owner to check for an unused upload in Storage.';}throw new Error((e instanceof Error?e.message:'Upload could not finish.')+cleanup);}
 return {bucket,path,mime_type:'image/webp',size_bytes:blob.size};
}
