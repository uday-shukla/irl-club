// These checks run both before bundling and at runtime. All VITE_ values are public.
export function isPublicSupabaseKey(value:string|undefined){
 if(!value||value.length>8192)return false;
 if(value.startsWith('sb_publishable_'))return value.length>20;
 try{const payload=JSON.parse(atob(value.split('.')[1].replaceAll('-','+').replaceAll('_','/')));return value.split('.').length===3&&payload.role==='anon';}catch{return false;}
}
export function siteOrigin(value:string){
 const url=new URL(value);const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
 if((url.protocol!=='https:'&&!(url.protocol==='http:'&&local))||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error('Use your HTTPS frontend origin with no path, query or credentials. HTTP is allowed only for localhost.');
 return url.origin;
}
export function validProjectUrl(value:string|undefined){if(!value)return false;try{siteOrigin(value);return true;}catch{return false;}}
