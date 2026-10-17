import {useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useLocation} from 'react-router-dom';
import {ArrowUpRight,Loader2,Mail,RefreshCw,ShieldAlert} from 'lucide-react';
import {useAuth} from '../auth/AuthProvider';
import {configured} from '../lib/supabase';
import {clearMediaCache} from '../lib/media-access';
import {readAccountAccess,sendSuspensionRequest,type AccountAccess,type SuspensionRequestKind} from '../lib/account-access';
import {BrandMark,Button,LoadingState} from './design-system';
import './account-access.css';

// Status is read from the database, never from a cached JWT role or auth metadata.
// Keep ClubProvider unmounted while suspended so normal data cannot remain visible.
export function AccountAccessGate({children}:{children:ReactNode}){
 const {session,loading,logout}=useAuth();const client=useQueryClient();const location=useLocation();
 const uid=session?.user.id;
 // Preserve existing password recovery and verification pages. These exact
 // routes do not grant club data access; the database restrictions still apply.
 const accountRecovery=['/auth/callback','/auth/reset-password','/auth/forgot-password','/auth/verify'].includes(location.pathname);
 const query=useQuery({queryKey:['account-access',uid??'anon'],queryFn:readAccountAccess,enabled:configured&&!loading&&!!uid&&!accountRecovery,
  staleTime:0,gcTime:0,retry:false,refetchOnWindowFocus:'always',refetchOnReconnect:'always',refetchInterval:uid&&!accountRecovery?5000:false,refetchIntervalInBackground:true});
 const status=query.data?.status;
 const previousUid=useRef(uid);
 useEffect(()=>{if(previousUid.current!==uid){previousUid.current=uid;void client.cancelQueries({queryKey:['admin-management']});client.removeQueries({queryKey:['admin-management']});}},[uid,client]);
 const previousPath=useRef(location.pathname);
 useEffect(()=>{if(previousPath.current!==location.pathname){previousPath.current=location.pathname;if(uid&&!accountRecovery)void query.refetch();}},[location.pathname,uid,accountRecovery,query.refetch]);
 useEffect(()=>{
  if(!uid||status==='active'&&!query.isError)return;
  clearMediaCache();
  for(const key of ['club','peers','admin-management']){void client.cancelQueries({queryKey:[key]});client.removeQueries({queryKey:[key]});}
 },[uid,status,query.isError,client]);
 if(!configured)return <>{children}</>;
 if(loading)return <div className="account-access-loading container"><LoadingState/></div>;
 if(!uid)return <>{children}</>;
 if(accountRecovery)return <>{children}</>;
 if(query.isPending)return <div className="account-access-loading container"><LoadingState/></div>;
 if(query.isError||!query.data||status==='unavailable')return <AccessUnavailable checking={query.isFetching} retry={()=>void query.refetch()} logout={logout}/>;
 if(status==='suspended')return <SuspensionScreen access={query.data} checking={query.isFetching} refresh={()=>query.refetch()} logout={logout}/>;
 return <>{children}</>;
}
function AccessUnavailable({checking,retry,logout}:{checking:boolean;retry:()=>void;logout:()=>Promise<void>}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function signOut(){setBusy(true);setError('');try{await logout();}catch{setError('Sign-out could not finish. Check your connection and retry.');}finally{setBusy(false);}}
 return <main className="account-access-page container"><div className="account-access-brand"><BrandMark/><span>IRL CLUB</span></div><section className="account-access-card"><ShieldAlert className="account-access-symbol" aria-hidden="true"/><p className="eyebrow">ACCOUNT ACCESS</p><h1>Let’s check your access.</h1><p className="account-access-intro">We couldn’t verify your account status. Please retry before continuing with your club account.</p>{error&&<p className="form-error" role="alert">{error}</p>}<div className="account-access-actions"><Button className="club-button" disabled={checking} onClick={retry}>{checking?'Checking…':'Retry access check'}</Button><Button className="club-button secondary-button" disabled={busy} onClick={()=>void signOut()}>{busy?'Signing out…':'Sign out'}</Button></div></section></main>;
}
function SuspensionScreen({access,checking,refresh,logout}:{access:AccountAccess;checking:boolean;refresh:()=>Promise<unknown>;logout:()=>Promise<void>}){
 const heading=useRef<HTMLHeadingElement>(null);const [kind,setKind]=useState<SuspensionRequestKind|null>(null),[message,setMessage]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[signingOut,setSigningOut]=useState(false);
 useEffect(()=>{heading.current?.focus();},[]);
 const openRequest=(type:SuspensionRequestKind)=>access.requests.some(r=>r.kind===type&&r.status==='open');
 const supportEmail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(access.supportEmail)?access.supportEmail:'';
 function start(type:SuspensionRequestKind){setKind(type);setMessage('');setError('');setNotice('');}
 async function submit(event:FormEvent){event.preventDefault();if(!kind||busy)return;setBusy(true);setError('');setNotice('');try{const result=await sendSuspensionRequest(kind,message);setNotice(result.alreadyOpen?'Your existing request is already with the moderation team.':'Your request was sent privately to the moderation team.');setKind(null);setMessage('');await refresh();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function signOut(){setSigningOut(true);setError('');try{await logout();}catch{setError('Sign-out could not finish. Check your connection and retry.');}finally{setSigningOut(false);}}
 return <main className="account-access-page container"><div className="account-access-brand"><BrandMark/><span>IRL CLUB</span><span>GOOD PEOPLE. CLEAR GROUND RULES.</span></div><section className="account-access-card">
  <div className="account-access-topline"><ShieldAlert className="account-access-symbol" aria-hidden="true"/><span className="account-access-status">ACCOUNT SUSPENDED</span></div>
  <p className="eyebrow">A PAUSE, WITH A WAY FORWARD</p><h1 ref={heading} tabIndex={-1}>Your account is suspended.</h1>
  <p className="account-access-intro">Your access to Moments, Circles, connections and your profile is paused. You can contact the hosting team or ask them to review the suspension.</p>
  <div className="account-access-reason"><h2>Reason for suspension</h2><p>{access.reason.trim()||'The hosting team has restricted this account. Contact support for more information.'}</p>{access.since&&<span>Recorded {new Date(access.since).toLocaleString('en-IN')}</span>}</div>
  <div className="account-access-actions"><Button className="club-button" disabled={busy||openRequest('appeal')} onClick={()=>start('appeal')}>Appeal suspension <ArrowUpRight size={17}/></Button><Button className="club-button secondary-button" disabled={busy||openRequest('support')} onClick={()=>start('support')}><Mail size={17}/>Contact Support</Button></div>
  <p className="account-access-note">An appeal asks for a review. It does not automatically restore access. Your existing account records and registrations are retained.</p>
  {supportEmail&&<a className="text-link account-access-email" href={'mailto:'+supportEmail+'?subject='+encodeURIComponent('IRL Club account suspension')}>Email support: {supportEmail}</a>}
  {kind&&<form className="account-access-form" onSubmit={event=>void submit(event)}><h2>{kind==='appeal'?'Ask for a review':'Contact the hosting team'}</h2><label className="field-label" htmlFor="suspension-message">{kind==='appeal'?'What would you like the team to review?':'How can the team help?'}<textarea id="suspension-message" className="club-input" rows={5} required minLength={10} maxLength={2000} value={message} disabled={busy} onChange={event=>setMessage(event.target.value)}/></label><span className="account-access-note">10–2,000 characters. Your message is private.</span><div className="account-access-actions"><Button type="submit" className="club-button" disabled={busy||message.trim().length<10}>{busy?<><Loader2 size={17} className="spin"/>Sending…</>:kind==='appeal'?'Submit appeal':'Send support request'}</Button><Button type="button" className="club-button secondary-button" disabled={busy} onClick={()=>setKind(null)}>Cancel</Button></div></form>}
  {error&&<p className="form-error account-access-feedback" role="alert">{error}</p>}{notice&&<p className="form-success account-access-feedback" role="status">{notice}</p>}
  {access.requests.length>0&&<section className="account-access-history"><h2>Your requests</h2>{access.requests.map(r=><article key={r.id}><div><h3>{r.kind==='appeal'?'Suspension appeal':'Support request'}</h3><span>{r.status==='open'?'Awaiting review':r.status==='resolved'?'Reviewed':'Dismissed'}</span></div><p>{r.message}</p>{r.resolution&&<p className="account-access-resolution">Team response: {r.resolution}</p>}<small>Sent {new Date(r.createdAt).toLocaleString('en-IN')}</small></article>)}</section>}
  <div className="account-access-footer"><button className="text-button" disabled={checking||busy} onClick={()=>void refresh()}><RefreshCw size={15}/>{checking?'Checking access…':'Check access again'}</button><button className="text-button" disabled={signingOut||busy} onClick={()=>void signOut()}>{signingOut?'Signing out…':'Sign out'}</button></div>
 </section></main>;
}
