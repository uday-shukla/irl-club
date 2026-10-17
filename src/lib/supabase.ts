import {actionError} from './action-errors';
import {isPublicSupabaseKey,validProjectUrl} from './environment';
import {boundedFetch} from './fetch';
import {createClient} from '@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL?.trim();
const key=import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const configured=validProjectUrl(url)&&isPublicSupabaseKey(key)&&!url?.includes('YOUR_');
// Never initialize an invented project or a service-role client.
export const supabase=configured?createClient(url!,key!,{global:{fetch:boundedFetch},auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,flowType:'pkce'}}):null;
export const projectUrl=configured?new URL(url!).origin:'';
export const publicKey=configured?key!:'';
export function requireSupabase(){if(!supabase)throw new Error('Connect your Supabase project using the README setup steps.');return supabase;}
export function safeError(error:unknown){
 const value=error&&typeof error==='object'?error as {code?:unknown;message?:unknown}:{};
 const e={code:typeof value.code==='string'?value.code:'',message:typeof value.message==='string'?value.message:''};
 if(e.code==='P0001'&&e.message){const known=actionError(e.message);if(known)return known;}
 if(e.code==='23505')return 'This name or slug is already in use. Choose a different one.';
 if(e.code==='42501')return 'You do not have permission for this action.';
 if(['23514','23502','22P02','22007','22008'].includes(e.code??''))return 'Check the required fields, dates, limits, and selected options.';
 if(e.message&&/failed to fetch|timed out|abort/i.test(e.message))return 'Check your connection and try again.';
 return 'This change could not be completed. Please retry. If it continues, contact the club.';
}
