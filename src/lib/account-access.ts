import {z} from 'zod';
import {requireSupabase} from './supabase';

const requestSchema=z.object({id:z.string(),kind:z.enum(['appeal','support']),status:z.enum(['open','resolved','dismissed']),message:z.string(),resolution:z.string(),createdAt:z.string(),resolvedAt:z.string().nullable()});
const accessSchema=z.object({status:z.enum(['active','suspended','unavailable']),reason:z.string(),since:z.string().nullable(),supportEmail:z.string(),requests:z.array(requestSchema)});
export type AccountAccess=z.infer<typeof accessSchema>;
export type SuspensionRequestKind='appeal'|'support';
export async function readAccountAccess():Promise<AccountAccess>{
 const {data,error}=await requireSupabase().rpc('irl_account_access');
 if(error)throw new Error('Your account access could not be checked. Retry, or contact the club.');
 const parsed=accessSchema.safeParse(data);
 if(!parsed.success)throw new Error('Your account access could not be checked. Ask the owner to verify the suspension update.');
 return parsed.data;
}
export async function sendSuspensionRequest(kind:SuspensionRequestKind,message:string){
 const {data,error}=await requireSupabase().rpc('irl_suspension_request',{p_kind:kind,p_message:message.trim()});
 if(error){
  if(error.code==='P0001'&&/Wait 24 hours/.test(error.message))throw new Error('Please wait 24 hours after your last reviewed request before sending another.');
  throw new Error('Your request could not be sent. Check your connection and account status, then retry.');
 }
 const parsed=z.object({ok:z.literal(true),requestId:z.string(),alreadyOpen:z.boolean()}).safeParse(data);
 if(!parsed.success)throw new Error('Your request could not be confirmed. Check your request history before retrying.');
 return parsed.data;
}
