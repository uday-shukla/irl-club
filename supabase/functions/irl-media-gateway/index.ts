// Read-only IRL media gateway. Deploy in the EXISTING Supabase project.
// Public images need anonymous calls; this handler verifies every supplied user
// JWT through Auth itself. Configure verify_jwt=false for THIS function only.
// Uses Supabase-provided server environment keys. Never put secrets in the app.
type Environment = (name: string) => string | undefined;
type Fetcher = typeof fetch;
declare const Deno: {env: {get: Environment}; serve(handler: (request: Request) => Promise<Response>): unknown};

const cors = {
 'Access-Control-Allow-Origin': '*',
 'Access-Control-Allow-Headers': 'authorization,apikey,content-type,x-client-info',
 'Access-Control-Allow-Methods': 'POST,OPTIONS',
 'Access-Control-Expose-Headers': 'Cache-Control,Content-Type,X-IRL-Media-Gateway',
 'X-IRL-Media-Gateway': '1',
 'Cache-Control': 'private, no-store, max-age=0',
 'CDN-Cache-Control': 'no-store',
 'Cloudflare-CDN-Cache-Control': 'no-store',
 'Surrogate-Control': 'no-store',
 'Pragma': 'no-cache',
 'Expires': '0',
 'Vary': 'Authorization,Origin',
 'X-Content-Type-Options': 'nosniff',
};
const validPath = /^[a-f0-9-]+\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/;
const types = new Set(['image/jpeg','image/png','image/webp']);
class GatewayError extends Error {
 constructor(readonly status: number, readonly code: string) { super(code); }
}
function response(status: number, code: string) {
 return new Response(JSON.stringify({code}), {status, headers: {...cors,'Content-Type':'application/json'}});
}
function keyFrom(env: Environment, plural: string, single: string, legacy: string) {
 const packed = env(plural);
 if (packed) {
  try { const value = JSON.parse(packed).default; if (typeof value === 'string' && value) return value; }
  catch { throw new GatewayError(503,'MEDIA_UNAVAILABLE'); }
 }
 return env(single) || env(legacy) || '';
}
async function readLimited(stream: ReadableStream<Uint8Array> | null, limit: number, signal: AbortSignal) {
 if (signal.aborted) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
 if (!stream) return new Uint8Array();
 const reader = stream.getReader(), chunks: Uint8Array[] = []; let size = 0;
 const abort = () => { void reader.cancel().catch(()=>{}); };
 signal.addEventListener('abort',abort,{once:true});
 try {
  while (true) {
   const part = await reader.read(); if (part.done) break;
   size += part.value.byteLength;
   if (size > limit) { await reader.cancel(); throw new GatewayError(413,'MEDIA_TOO_LARGE'); }
   chunks.push(part.value);
  }
  if (signal.aborted) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
 } finally { signal.removeEventListener('abort',abort); reader.releaseLock(); }
 const bytes = new Uint8Array(size); let offset = 0;
 for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.byteLength; }
 return bytes;
}
function isImage(bytes: Uint8Array, mime: string) {
 if (mime==='image/png') return bytes.length>=8 && [137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b);
 if (mime==='image/jpeg') return bytes.length>=3 && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
 return bytes.length>=12 && String.fromCharCode(...bytes.subarray(0,4))==='RIFF'
  && String.fromCharCode(...bytes.subarray(8,12))==='WEBP';
}

export function createMediaGateway(env: Environment, fetcher: Fetcher = fetch) {
 return async (req: Request): Promise<Response> => {
  if (req.method==='OPTIONS') return new Response(null,{status:204,headers:cors});
  if (req.method!=='POST') return response(405,'METHOD_NOT_ALLOWED');
  const controller = new AbortController(), timer = setTimeout(()=>controller.abort(),15_000);
  const abort = ()=>controller.abort();
  if (req.signal.aborted) abort(); else req.signal.addEventListener('abort',abort,{once:true});
  try {
   const base = env('SUPABASE_URL') || '';
   const project = new URL(base);
   if (project.protocol!=='https:' || !/^[a-z0-9-]+\.supabase\.co$/.test(project.hostname)
    || project.port || project.username || project.password || project.pathname!=='/' || project.search || project.hash)
    throw new GatewayError(503,'MEDIA_UNAVAILABLE');
   const publicKey = keyFrom(env,'SUPABASE_PUBLISHABLE_KEYS','SUPABASE_PUBLISHABLE_KEY','SUPABASE_ANON_KEY');
   const secret = keyFrom(env,'SUPABASE_SECRET_KEYS','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_ROLE_KEY');
   if (!publicKey || !secret || /[\r\n]/.test(publicKey+secret)) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
   if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json'))
    throw new GatewayError(415,'INVALID_REQUEST');
   if (Number(req.headers.get('content-length') || 0)>2048) throw new GatewayError(413,'INVALID_REQUEST');
   let input: {bucket?: unknown; path?: unknown};
   try { input = JSON.parse(new TextDecoder().decode(await readLimited(req.body,2048,controller.signal))); }
   catch (error) { if (error instanceof GatewayError) throw error; throw new GatewayError(400,'INVALID_REQUEST'); }
   if (!input || typeof input!=='object' || Array.isArray(input)
    || Object.keys(input).some(k=>!['bucket','path'].includes(k))
    || typeof input.bucket!=='string' || !['avatars','moment-media'].includes(input.bucket)
    || typeof input.path!=='string' || input.path.length>255 || !validPath.test(input.path))
    throw new GatewayError(400,'INVALID_REQUEST');
   const bucket = input.bucket as string, path = input.path;
   const authorization = req.headers.get('authorization');
   let token = '';
   if (authorization!==null) {
    const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization);
    if (!match || match[1].length>8192 || match[1]===publicKey || match[1]===secret)
     throw new GatewayError(401,'SESSION_REQUIRED');
    token = match[1];
   }
   const headers = {apikey: publicKey,...(token ? {Authorization:'Bearer '+token} : {})};
   const call = (url: string, init: RequestInit = {}) => fetcher(url,{
    ...init, cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal,
   });
   let identity = '';
   const verifyUser = async () => {
    if (!token) return;
    const auth = await call(project.origin+'/auth/v1/user',{headers});
    if ([401,403].includes(auth.status)) throw new GatewayError(401,'SESSION_REQUIRED');
    if (!auth.ok) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
    let user: {id?: unknown};
    try { user = JSON.parse(new TextDecoder().decode(await readLimited(auth.body,65536,controller.signal))); }
    catch { throw new GatewayError(503,'MEDIA_UNAVAILABLE'); }
    if (typeof user?.id!=='string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(user.id) || identity && identity!==user.id)
     throw new GatewayError(401,'SESSION_REQUIRED');
    identity = user.id;
   };
   const authorize = async () => {
    const decision = await call(project.origin+'/rest/v1/rpc/irl_authorize_media',{
     method:'POST',headers:{...headers,'Content-Type':'application/json'},
     body:JSON.stringify({p_bucket:bucket,p_path:path}),
    });
    if ([401,403].includes(decision.status)) throw new GatewayError(401,'SESSION_REQUIRED');
    if (!decision.ok) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
    const value = new TextDecoder().decode(await readLimited(decision.body,128,controller.signal));
    if (value.trim()==='false') throw new GatewayError(403,'MEDIA_FORBIDDEN');
    if (value.trim()!=='true') throw new GatewayError(503,'MEDIA_UNAVAILABLE');
   };
   await verifyUser(); await authorize();
   // A server-only credential downloads bytes AFTER the caller's decision.
   // The fresh upstream URL is never returned, logged or used in an <img>.
   // Origin client reads are blocked by the companion restrictive policy.
   const upstream = new URL('/storage/v1/object/authenticated/'+bucket+'/'+path,project);
   upstream.searchParams.set('irlGatewayRead',crypto.randomUUID());
   const image = await call(upstream.href,{headers:{apikey:secret,
    ...(secret.startsWith('eyJ') ? {Authorization:'Bearer '+secret} : {})}});
   if (!image.ok) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
   const mime = (image.headers.get('content-type') || '').split(';')[0].toLowerCase().trim();
   if (!types.has(mime)) { await image.body?.cancel(); throw new GatewayError(503,'MEDIA_UNAVAILABLE'); }
   const limit = (bucket==='avatars' ? 3 : 5)*1024*1024;
   const bytes = await readLimited(image.body,limit,controller.signal);
   if (!isImage(bytes,mime)) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
   // Revocation/suspension during the download must win before bytes are sent.
   await verifyUser(); await authorize();
   if (controller.signal.aborted) throw new GatewayError(503,'MEDIA_UNAVAILABLE');
   return new Response(bytes,{status:200,headers:{...cors,'Content-Type':mime}});
  } catch (error) {
   // Never expose upstream errors, signed URLs, tokens, env keys or image paths.
   return error instanceof GatewayError ? response(error.status,error.code) : response(503,'MEDIA_UNAVAILABLE');
  } finally { clearTimeout(timer); req.signal.removeEventListener('abort',abort); }
 };
}
if (typeof Deno!=='undefined') Deno.serve(createMediaGateway(name=>Deno.env.get(name)));
