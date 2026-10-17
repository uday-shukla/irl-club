import {projectUrl,publicKey,requireSupabase} from './supabase';
import {boundedFetch} from './fetch';
const REUSE=90_000;
let scope='',generation=0;
const cache=new Map<string,{url:string;expires:number;signature:string}>();
const liveUrls=new Set<string>();
const pending=new Map<string,{controller:AbortController;promise:Promise<string>;generation:number}>();
const failure=()=>new Error('Some photos could not load. Retry to refresh access.');
function invalidate(){
 generation++;
 for(const {controller} of pending.values())controller.abort();
 pending.clear();
 for(const url of liveUrls)URL.revokeObjectURL(url);
 liveUrls.clear();
 cache.clear();
}
export function clearMediaCache(){scope='';invalidate();}
export function setMediaScope(next:string){if(next!==scope){scope=next;invalidate();}}
async function loadPath(bucket:'moment-media'|'avatars',path:string,token:number,jwt?:string){
 if(token!==generation)throw failure();
 const key=bucket+':'+path,entry=cache.get(key),running=pending.get(key);
 if(entry&&entry.expires>Date.now())return entry.url;
 if(running?.generation===token)return running.promise;
 const controller=new AbortController();
 const promise=(async()=>{
  const response=await boundedFetch(projectUrl+'/functions/v1/irl-media-gateway',{
   method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json',...(jwt?{Authorization:'Bearer '+jwt}:{})},
   body:JSON.stringify({bucket,path}),credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal,
  });
  const mime=(response.headers.get('content-type')||'').split(';')[0];
  if(!response.ok||!['image/jpeg','image/png','image/webp'].includes(mime))throw failure();
  const blob=await response.blob();
  if(!blob.size||blob.size>(bucket==='avatars'?3:5)*1024*1024||token!==generation||controller.signal.aborted)throw failure();
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  if(token!==generation||controller.signal.aborted)throw failure();
  const signature=mime+':'+blob.size+':'+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
  const previous=cache.get(key),url=previous?.signature===signature?previous.url:URL.createObjectURL(blob);
  liveUrls.add(url);cache.set(key,{url,expires:Date.now()+REUSE,signature});return url;
 })();
 const task={controller,promise,generation:token};pending.set(key,task);
 try{return await promise;}finally{if(pending.get(key)===task)pending.delete(key);}
}
// Keep the existing callers and Map API. Values now refer to local image Blobs,
// never to bearer links. Already downloaded bytes cannot be remotely recalled.
export async function signedMedia(bucket:'moment-media'|'avatars',paths:string[]){
 const unique=[...new Set(paths.filter(Boolean))];const urls=new Map<string,string>();const missing:string[]=[];const now=Date.now(),token=generation;
 for(const path of unique){const entry=cache.get(bucket+':'+path);if(entry&&entry.expires>now)urls.set(path,entry.url);else missing.push(path);}
 if(!missing.length)return urls;
 try{
  const {data,error}=await requireSupabase().auth.getSession();
  if(error||token!==generation)throw failure();
  const jwt=data.session?.access_token;let cursor=0;
  async function worker(){while(cursor<missing.length){
   const path=missing[cursor++];
   urls.set(path,await loadPath(bucket,path,token,jwt));
  }}
  await Promise.all(Array.from({length:Math.min(4,missing.length)},worker));
  if(token!==generation||urls.size<unique.length)throw failure();
 }catch{throw failure();}
 // Callers may still display older results. Revoke those Blobs on scope change,
 // and reauthorize expired entries without invalidating unchanged image URLs.
 return urls;
}
