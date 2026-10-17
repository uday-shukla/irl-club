import {z} from 'zod';
import {requireSupabase,safeError} from './supabase';
const schema=z.array(z.object({id:z.string(),appliedAt:z.string(),declinedAt:z.string(),declinedBy:z.string().nullable(),allowedAt:z.string(),allowedBy:z.string().nullable(),consumedAt:z.string().nullable(),answers:z.array(z.object({label:z.string(),kind:z.string(),value:z.unknown()}))}));
export type ReapplicationHistory=z.infer<typeof schema>;
export async function readRegistrationHistory(id:string):Promise<ReapplicationHistory>{const {data,error}=await requireSupabase().rpc('irl_registration_history',{p_registration:id});if(error)throw new Error(safeError(error));const parsed=schema.safeParse(data);if(!parsed.success)throw new Error('The previous application details could not be verified. Ask the Owner to check the reapplication update.');return parsed.data;}
