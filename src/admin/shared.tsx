import {useState} from 'react';
import {toast} from 'sonner';
import {Button} from '../components/design-system';
import {useClub} from '../state';
import type {Action} from '../lib/product';
export function Status({value}:{value:string}){return <span className={'admin-status status-'+value}>{value.replaceAll('_',' ').replaceAll('-',' ')}</span>;}
export function Heading({eyebrow='HOST WORKSPACE',title,description,children}:{eyebrow?:string;title:string;description?:string;children?:React.ReactNode}){return <div className="admin-page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description&&<p>{description}</p>}</div>{children}</div>;}
export function useAction(){const {execute}=useClub();const [busy,setBusy]=useState(false);async function run(a:Action,message?:string){setBusy(true);try{const value=await execute(a);if(message)toast.success(message);return value;}catch(e){toast.error((e as Error).message);return null;}finally{setBusy(false);}}return {run,busy};}
export function Submit({busy,label='Save changes'}:{busy:boolean;label?:string}){return <Button type="submit" className="club-button" disabled={busy}>{busy?'Saving…':label}</Button>;}
