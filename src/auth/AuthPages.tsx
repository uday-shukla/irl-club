import {useEffect,useId,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams,type Location} from 'react-router-dom';
import {useForm} from 'react-hook-form';
import {zodResolver} from '@hookform/resolvers/zod';
import {z} from 'zod';
import {ArrowLeft,Eye,EyeOff,Loader2,MailCheck,ShieldCheck} from 'lucide-react';
import {Button,BrandMark} from '../components/design-system';
import {Input} from '../components/ui/input';
import {requireSupabase} from '../lib/supabase';
import {authDestination,readIntent,rememberAuthReturn,safeNext,takeAuthReturn} from '../lib/auth-intent';
import {useAuth} from './AuthProvider';
import {authError} from '../lib/auth-errors';
export {safeNext} from '../lib/auth-intent';
export type AuthMode='login'|'signup'|'forgot'|'reset'|'verify';
export const authTitles:Record<AuthMode,string>={login:'Log in to IRL Club',signup:'Create your account',forgot:'Get back to your good plans',reset:'Choose a new password',verify:'Check your inbox'};
const base=z.object({name:z.string().max(60),email:z.string().trim().email('Enter a valid email address.'),password:z.string(),confirm:z.string()});
const strong=z.string().min(10,'Use at least 10 characters.').max(64,'Use no more than 64 characters.');
type Fields=z.infer<typeof base>;
function fields(mode:AuthMode){
 let schema=base;
 if(mode==='login')schema=schema.extend({password:z.string().min(1,'Enter your password.')});
 if(mode==='signup')schema=schema.extend({name:z.string().trim().min(2,'Tell us your name.').max(60),password:strong});
 if(mode==='reset')schema=schema.extend({email:z.string(),password:strong});
 return schema.superRefine((v,ctx)=>{if(['signup','reset'].includes(mode)&&v.confirm!==v.password)ctx.addIssue({code:z.ZodIssueCode.custom,path:['confirm'],message:'Your passwords don’t match.'});});
}
function onboarding(value:boolean){try{if(value)sessionStorage.setItem('irl-auth-onboarding','1');else sessionStorage.removeItem('irl-auth-onboarding');}catch{}}
export function AuthForm({mode,next,onSuccess,onBusyChange,background}:{mode:AuthMode;next:string;onSuccess:(destination:string)=>void;onBusyChange?:(busy:boolean)=>void;background?:Location}){
 const {session}=useAuth();const id=useId();const active=useRef(true),completed=useRef(false);
 const [error,setError]=useState(''),[message,setMessage]=useState(''),[verify,setVerify]=useState(false),[verificationSent,setVerificationSent]=useState(false),[existingAccount,setExistingAccount]=useState(false),[googleBusy,setGoogleBusy]=useState(false),[busy,setBusy]=useState(false),[visible,setVisible]=useState(false),[confirmVisible,setConfirmVisible]=useState(false),[cooldown,setCooldown]=useState(0);
 const {register,handleSubmit,watch,resetField,formState:{errors}}=useForm<Fields>({resolver:zodResolver(fields(mode)),defaultValues:{name:'',email:session?.user.email??'',password:'',confirm:''}});
 useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 useEffect(()=>{onBusyChange?.(busy||googleBusy);return()=>onBusyChange?.(false);},[busy,googleBusy,onBusyChange]);
 useEffect(()=>{if(cooldown<=0)return;const timer=setTimeout(()=>setCooldown(v=>v-1),1000);return()=>clearTimeout(timer);},[cooldown]);
 useEffect(()=>{if(session&&!busy&&!googleBusy&&!completed.current&&['login','signup'].includes(mode)){completed.current=true;onboarding(false);onSuccess(authDestination(next));}},[session,busy,googleBusy,mode,next,onSuccess]);
 const authLink=(path:string)=>path+'?next='+encodeURIComponent(safeNext(next));
 const switchProps={state:background?{backgroundLocation:background}:undefined,replace:!!background};
 const showExistingAccount=()=>{onboarding(false);setExistingAccount(true);setVerificationSent(false);setVerify(false);setMessage('');setError('');resetField('password');resetField('confirm');};
 const complete=(newAccount=false)=>{if(!active.current)return;completed.current=true;onboarding(false);onSuccess(authDestination(next,newAccount));};
 async function submit(values:Fields){
  setError('');setMessage('');setBusy(true);
  try{
   const client=requireSupabase();rememberAuthReturn(next);
   if(mode==='signup'){
    const {data,error:e}=await client.auth.signUp({email:values.email,password:values.password,options:{data:{full_name:values.name.trim()},emailRedirectTo:location.origin+'/auth/callback'}});if(!active.current)return;if(e){if(['user_already_exists','email_exists'].includes(e.code??'')||/^user already registered\.?$/i.test(e.message)){showExistingAccount();return;}throw e;}
    if(!data.session&&Array.isArray(data.user?.identities)&&data.user.identities.length===0){showExistingAccount();return;}
    if(data.session)complete(true);else{onboarding(true);setVerify(true);setVerificationSent(true);resetField('password');resetField('confirm');setMessage('Check your email to verify your account. Open the newest link in this browser to finish joining IRL Club.');}
   }else if(mode==='login'){
    const {data,error:e}=await client.auth.signInWithPassword({email:values.email,password:values.password});if(e)throw e;if(!data?.session)throw new Error('Sign-in did not create a session. Please retry.');complete();
   }else if(mode==='forgot'){
    const {error:e}=await client.auth.resetPasswordForEmail(values.email,{redirectTo:location.origin+'/auth/callback?next=/auth/reset-password'});if(e)throw e;if(active.current)setMessage('If there’s an account with that email, a reset link is on its way. Open it in this browser.');
   }else if(mode==='verify'){
    const {error:e}=await client.auth.resend({type:'signup',email:values.email,options:{emailRedirectTo:location.origin+'/auth/callback'}});if(e)throw e;if(active.current){setMessage('If verification is needed, a new link is on its way. Check your email and spam folder.');setCooldown(60);}
   }else{
    if(!session)throw new Error('Open the password-reset link from your email first.');const {error:e}=await client.auth.updateUser({password:values.password});if(e)throw e;if(active.current){resetField('password');resetField('confirm');setMessage('Your password is updated.');}
   }
  }catch(e){if(active.current){setError(authError(e));if((e as {code?:string})?.code==='email_not_confirmed'||(e instanceof Error&&/email.*not.*confirm/i.test(e.message)))setVerify(true);}}
  finally{if(active.current)setBusy(false);}
 }
 async function resend(){
  const email=watch('email').trim();if(!z.string().email().safeParse(email).success){setError('Enter your email address first.');return;}setError('');setBusy(true);
  try{rememberAuthReturn(next);const {error:e}=await requireSupabase().auth.resend({type:'signup',email,options:{emailRedirectTo:location.origin+'/auth/callback'}});if(e)throw e;if(active.current){setMessage('If verification is needed, a new link is on its way. Check your email and spam folder.');setCooldown(60);}}
  catch(e){if(active.current)setError(authError(e));}finally{if(active.current)setBusy(false);}
 }
 async function google(){
  setError('');setGoogleBusy(true);
  try{rememberAuthReturn(next);onboarding(mode==='signup');const {error:e}=await requireSupabase().auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/auth/callback'}});if(e)throw e;}
  catch(e){if(active.current){setError(authError(e));setGoogleBusy(false);}}
 }
 const fieldError=(name:keyof Fields)=>errors[name]?<span id={id+'-'+name+'-error'} className="form-error">{errors[name]?.message}</span>:null;
 const inputErrors=(name:keyof Fields)=>({'aria-invalid':!!errors[name],'aria-describedby':errors[name]?id+'-'+name+'-error':undefined});
 return <div className="auth-form-content">
  {mode==='login'&&!verificationSent&&!existingAccount&&<><Button type="button" className="club-button secondary-button full-width google-button" disabled={busy||googleBusy} onClick={()=>void google()}>{googleBusy?<Loader2 className="spin" size={18}/>:<span aria-hidden="true" className="google-mark">G</span>}Continue with Google</Button><div className="auth-divider">or use your email</div></>}
  {existingAccount?<section className="auth-verification-panel" aria-label="Existing account">
   <div className="form-success auth-message" role="status"><ShieldCheck size={20}/><div><h2>This email is already registered.</h2><p>Your account is ready when you are. Log in, or set or reset your password securely by email.</p></div></div>
   <p className="verification-address">Continue with <strong>{watch('email')}</strong>.</p>
   <Button asChild className="club-button full-width"><Link to={authLink('/auth/login')} {...switchProps}>Log in</Link></Button>
   <Button asChild variant="outline" className="club-button full-width"><Link to={authLink('/auth/forgot-password')} {...switchProps}>Set or reset password</Link></Button>
   <button type="button" className="text-button verification-change" onClick={()=>{setExistingAccount(false);setMessage('');setError('');}}>Use a different email</button>
  </section>:verificationSent?<section className="auth-verification-panel" aria-busy={busy}>
   <div className="form-success auth-message" role="status"><MailCheck size={20}/><p>{message}</p></div>
   <p className="verification-address">For <strong>{watch('email')}</strong>. Open the link in this browser to continue your plan.</p>
   {error&&<p className="form-error auth-message" role="alert">{error}</p>}
   <Button type="button" className="club-button full-width" disabled={busy||cooldown>0} onClick={()=>void resend()}>{busy?'Please wait…':cooldown?`Resend available in ${cooldown}s`:'Resend verification email'}</Button>
   <button type="button" className="text-button verification-change" disabled={busy} onClick={()=>{setVerificationSent(false);setVerify(false);setMessage('');setError('');}}>Use a different email</button>
  </section>:<form onSubmit={handleSubmit(submit)} className="profile-form auth-form" noValidate aria-busy={busy||googleBusy}>
   {mode==='signup'&&<label className="field-label">Your name<Input className="club-input" autoComplete="name" maxLength={60} {...inputErrors('name')} {...register('name')}/>{fieldError('name')}</label>}
   {mode!=='reset'&&<label className="field-label">Email<Input type="email" aria-label="Email" inputMode="email" autoCapitalize="none" spellCheck={false} className="club-input" autoComplete="email" {...inputErrors('email')} {...register('email')}/>{fieldError('email')}</label>}
   {!['forgot','verify'].includes(mode)&&<label className="field-label">Password<span className="password-input"><Input type={visible?'text':'password'} aria-label="Password" className="club-input" autoComplete={mode==='login'?'current-password':'new-password'} {...inputErrors('password')} {...register('password')}/><button type="button" className="password-toggle" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(v=>!v)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span>{fieldError('password')}{mode!=='login'&&<span className="input-hint">10–64 characters. Make it yours.</span>}</label>}
   {['signup','reset'].includes(mode)&&<label className="field-label">Confirm password<span className="password-input"><Input type={confirmVisible?'text':'password'} aria-label="Confirm password" className="club-input" autoComplete="new-password" {...inputErrors('confirm')} {...register('confirm')}/><button type="button" className="password-toggle" aria-label={confirmVisible?'Hide confirmation password':'Show confirmation password'} aria-pressed={confirmVisible} onClick={()=>setConfirmVisible(v=>!v)}>{confirmVisible?<EyeOff size={18}/>:<Eye size={18}/>}</button></span>{fieldError('confirm')}</label>}
   {mode==='login'&&<Link className="auth-forgot text-button" to={authLink('/auth/forgot-password')} {...switchProps}>Forgot your password?</Link>}
   {error&&<p className="form-error auth-message" role="alert">{error}</p>}{message&&<div className="form-success auth-message" role="status"><MailCheck size={20}/><p>{message}</p></div>}
   <div className="auth-submit"><Button type="submit" className="club-button full-width" disabled={busy||googleBusy||mode==='verify'&&cooldown>0}>{busy?<><Loader2 size={17} className="spin"/>Please wait…</>:mode==='signup'?'Create account':mode==='login'?'Log in':mode==='forgot'?'Send reset link':mode==='verify'?cooldown?`Try again in ${cooldown}s`:'Resend verification email':'Update password'}</Button></div>
  </form>}
  {verify&&!verificationSent&&mode!=='verify'&&<div className="verification-actions"><p>Your email needs a quick hello before member actions.</p><button type="button" className="text-button" disabled={busy||googleBusy||cooldown>0} onClick={()=>void resend()}>{cooldown?`Resend available in ${cooldown}s`:'Resend verification email'}</button></div>}
  {mode==='reset'&&message&&<Button asChild variant="outline" className="club-button full-width"><Link to={safeNext(readIntent()?.path??next)}>Back to your plans</Link></Button>}
  {!existingAccount&&<p className="auth-switch">{mode==='signup'?<>Already in the club? <Link to={authLink('/auth/login')} {...switchProps}>Log in</Link></>:mode==='login'?<>Your first good plan? <Link to={authLink('/auth/signup')} {...switchProps}>Create account</Link></>:<Link to={authLink('/auth/login')} {...switchProps}>Back to log in</Link>}</p>}
  <p className="modal-reassurance"><ShieldCheck size={16}/>Private details stay with you and authorized hosts.</p>
 </div>;
}
export function AuthPage({mode}:{mode:AuthMode}){
 const [params]=useSearchParams();const navigate=useNavigate();const next=safeNext(params.get('next'));
 const title={login:<>Good to<br/><em>see you.</em></>,signup:<>Make room<br/>for <em>real life.</em></>,forgot:<>Let’s get<br/>you <em>back in.</em></>,reset:<>A fresh<br/><em>start.</em></>,verify:<>A quick<br/><em>hello.</em></>}[mode];
 return <div className="auth-page container"><div className="auth-editorial"><BrandMark/><p className="eyebrow">YOUR NEXT FAVORITE MEMORY STARTS HERE</p><h1>{title}</h1><p>Good plans. Shared experiences. A city that feels a little more like yours.</p><Link className="text-link auth-browse-back" to={next}><ArrowLeft size={16}/>Keep exploring</Link></div><section className="auth-panel"><h2>{authTitles[mode]}</h2><AuthForm key={mode} mode={mode} next={next} onSuccess={destination=>navigate(destination,{replace:true})}/></section></div>;
}
const exchanges=new Map<string,{time:number;promise:Promise<void>}>();
export function AuthCallback(){
 const navigate=useNavigate();const [error,setError]=useState('');const p=new URLSearchParams(location.search);const recovery=p.get('type')==='recovery'||p.get('next')==='/auth/reset-password';
 useEffect(()=>{
  let active=true;const p=new URLSearchParams(location.search);const code=p.get('code'),token=p.get('token_hash'),type=p.get('type');
  const failure=p.get('error_description')??new URLSearchParams(location.hash.slice(1)).get('error_description');const bounded=(code?.length??0)<=4096&&(token?.length??0)<=4096;const key=!bounded?'':code?'code:'+code:token?'token:'+token+':'+type:'';
  const now=Date.now();for(const [id,entry] of exchanges)if(now-entry.time>120_000)exchanges.delete(id);while(exchanges.size>=20)exchanges.delete(exchanges.keys().next().value!);
  const exchange=async()=>{if(failure)throw new Error(failure);if(!bounded||!code&&!(token&&['signup','email','recovery','invite'].includes(type??'')))throw new Error('This sign-in link has expired or is invalid.');const client=requireSupabase();if(code){const {error:e}=await client.auth.exchangeCodeForSession(code);if(e)throw e;}else if(token){const {error:e}=await client.auth.verifyOtp({token_hash:token,type:type as 'signup'|'email'|'recovery'|'invite'});if(e)throw e;}};
  if(key&&!exchanges.has(key))exchanges.set(key,{time:now,promise:exchange()});
  void (key?exchanges.get(key)!.promise:exchange()).then(async()=>{
   const {data,error:e}=await requireSupabase().auth.getSession();if(e||!data.session)throw new Error('This sign-in link has expired. Please sign in again.');
   if(active){const reset=p.get('next')==='/auth/reset-password'||type==='recovery';let welcome=false;try{welcome=sessionStorage.getItem('irl-auth-onboarding')==='1';}catch{}onboarding(false);navigate(reset?'/auth/reset-password':authDestination(takeAuthReturn(),welcome),{replace:true});}
  }).catch(e=>{if(active)setError(authError(e));});return()=>{active=false;};
 },[navigate]);
 return <div className="page-shell container auth-callback"><BrandMark/><h1>{error?'Let’s try that again.':'A moment. You’re almost in.'}</h1>{error?<><p role="alert" className="form-error">{error}</p><div className="error-actions"><Button asChild className="club-button"><Link to={'/auth/login?next='+encodeURIComponent(safeNext(readIntent()?.path??null))}>Back to log in</Link></Button><Button asChild variant="outline" className="club-button"><Link to={recovery?'/auth/forgot-password':'/auth/verify'}>{recovery?'Request a new reset link':'Resend verification email'}</Link></Button></div></>:<Loader2 className="spin" aria-label="Completing sign-in"/>}</div>;
}
