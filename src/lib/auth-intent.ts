export type AuthIntent={kind:'path'|'join'|'save'|'circle'|'connection';path:string;targetId?:string;contextId?:string;chosen?:boolean;createdAt?:number};
const KEY='irl-auth-intent',RETURN_KEY='irl-auth-next',TTL=30*60_000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds=['path','join','save','circle','connection'];
const fresh=(time:unknown)=>typeof time==='number'&&Number.isFinite(time)&&time<=Date.now()+1000&&Date.now()-time<=TTL;

export function safeNext(value:string|null){
 if(!value||value.length>1024||!value.startsWith('/')||/[\\\u0000-\u0020\u007f]/.test(value))return '/discover';
 try{
  const decoded=decodeURIComponent(value),target=new URL(value,'https://irl.invalid');
  if(/[\\\u0000-\u001f\u007f]/.test(decoded)||target.origin!=='https://irl.invalid')return '/discover';
  let path=target.pathname;
  for(let i=0;i<6;i++){
   const normalized=new URL(path,'https://irl.invalid');
   if(path.startsWith('//')||/[\\\u0000-\u001f\u007f]/.test(path)||normalized.origin!=='https://irl.invalid'||normalized.pathname.startsWith('//')||normalized.pathname==='/auth'||normalized.pathname.startsWith('/auth/'))return '/discover';
   if(!/%[0-9a-f]{2}/i.test(path))return target.pathname+target.search+target.hash;
   const next=decodeURIComponent(path);if(next===path)return target.pathname+target.search+target.hash;path=next;
  }
  return '/discover';
 }catch{return '/discover';}
}
export function rememberIntent(intent:AuthIntent){
 if(!kinds.includes(intent.kind)||intent.kind!=='path'&&(typeof intent.targetId!=='string'||!UUID.test(intent.targetId))||intent.kind==='connection'&&(typeof intent.contextId!=='string'||!UUID.test(intent.contextId)))throw new Error('This action is no longer available.');
 const value:AuthIntent={kind:intent.kind,path:safeNext(intent.path),createdAt:Date.now()};
 if(intent.kind!=='path')value.targetId=intent.targetId;
 if(intent.kind==='connection'){value.contextId=intent.contextId;value.chosen=intent.chosen!==false;}
 const serialized=JSON.stringify(value);if(serialized.length>1600)throw new Error('This action is no longer available.');
 try{sessionStorage.setItem(KEY,serialized);}catch{}
 return value;
}
export function readIntent():AuthIntent|null{
 try{
  const raw=sessionStorage.getItem(KEY);if(!raw)return null;
  if(raw.length>1600){clearIntent();return null;}
  const v=JSON.parse(raw);
  if(!v||!kinds.includes(v.kind)||typeof v.path!=='string'||safeNext(v.path)!==v.path||!fresh(v.createdAt)||v.kind!=='path'&&(typeof v.targetId!=='string'||!UUID.test(v.targetId))||v.kind==='connection'&&(typeof v.contextId!=='string'||!UUID.test(v.contextId)||typeof v.chosen!=='boolean')){clearIntent();return null;}
  return {kind:v.kind,path:v.path,createdAt:v.createdAt,...(v.kind!=='path'?{targetId:v.targetId}:{}),...(v.kind==='connection'?{contextId:v.contextId,chosen:v.chosen}:{})};
 }catch{clearIntent();return null;}
}
export function clearIntent(){try{sessionStorage.removeItem(KEY);}catch{}}
export function authDestination(next:string,onboarding=false){return onboarding?'/profile?welcome=1&next='+encodeURIComponent(safeNext(next)):safeNext(next);}
export function rememberAuthReturn(next:string){try{sessionStorage.setItem(RETURN_KEY,JSON.stringify({path:safeNext(next),createdAt:Date.now()}));}catch{}}
export function takeAuthReturn(){
 let next:string|null=null;
 try{const raw=sessionStorage.getItem(RETURN_KEY);sessionStorage.removeItem(RETURN_KEY);if(raw&&raw.length<=1400){const v=JSON.parse(raw);if(v&&typeof v.path==='string'&&fresh(v.createdAt))next=v.path;}}catch{}
 return safeNext(next??readIntent()?.path??null);
}
