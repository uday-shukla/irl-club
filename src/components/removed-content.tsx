import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {z} from 'zod';
import {useClub} from '../state';
import {requireSupabase,safeError} from '../lib/supabase';
import {Button} from './design-system';
import {ActionDialog} from './action-dialog';

const removed=z.array(z.object({id:z.string(),name:z.string(),status:z.string(),deletedAt:z.string(),deletedBy:z.string(),reason:z.string(),memberCount:z.number().optional(),momentCount:z.number().optional(),registrationCount:z.number().optional()}));
type Item=z.infer<typeof removed>[number];
export function RemovedContent({kind}:{kind:'Circle'|'Moment'}){
 const {state,execute}=useClub();const [restore,setRestore]=useState<Item|null>(null);
 const query=useQuery({queryKey:['admin-management',state.memberId,'removed-content',kind],enabled:state.isOwner,queryFn:async()=>{const {data,error}=await requireSupabase().rpc('irl_removed_content',{p_kind:kind});if(error)throw new Error(safeError(error));const parsed=removed.safeParse(data);if(!parsed.success)throw new Error('Deleted content could not be verified. Ask the Owner to check the update.');return parsed.data;},refetchOnWindowFocus:true,refetchInterval:30_000});
 if(!state.isOwner)return null;
 return <details className="admin-panel"><summary>Deleted {kind==='Circle'?'Circles':'Moments'} · database records kept</summary><p>Only the Owner can restore these items. Restoring uses the stored status and existing eligibility rules.</p>{query.isPending&&<p>Loading deleted content…</p>}{query.error&&<p role="alert" className="form-error">{query.error.message}</p>}{query.data?.map(item=><article className="admin-panel" key={item.id}><h2>{item.name}</h2><p>Stored status: {item.status} · Removed {new Date(item.deletedAt).toLocaleString('en-IN')}</p><p>{item.reason}</p><p>{kind==='Circle'?`${item.memberCount??0} memberships and ${item.momentCount??0} linked Moments retained`:`${item.registrationCount??0} registrations retained`}</p><Button variant="outline" className="club-button" onClick={()=>setRestore(item)}>Restore {kind}</Button></article>)}{query.data?.length===0&&<p>No deleted {kind==='Circle'?'Circles':'Moments'}.</p>}<ActionDialog open={!!restore} onClose={()=>setRestore(null)} title={'Restore '+(restore?.name??kind)+'?'} description="This item returns with its stored status. A published event may become visible and accept registrations again under its existing rules. Memberships, application decisions and permissions stay as stored." action={'Restore '+kind} reasonLabel="Reason for restoration" onConfirm={async reason=>{await execute({type:kind==='Circle'?'circle-restore':'moment-restore',...(kind==='Circle'?{circleId:restore!.id}:{momentId:restore!.id}),expectedName:restore!.name,reason});await query.refetch();}}/></details>;
}
