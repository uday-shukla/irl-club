import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import type {Session} from '@supabase/supabase-js';
import {supabase,requireSupabase} from '../lib/supabase';
import {clearIntent} from '../lib/auth-intent';
type Auth={session:Session|null;loading:boolean;error:string;logout:()=>Promise<void>};
const Context=createContext<Auth|null>(null);
export function AuthProvider({children}:{children:ReactNode}){
 const [session,setSession]=useState<Session|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');
 useEffect(()=>{
  if(!supabase){setLoading(false);return;}
  let active=true,version=0;const start=version;
  const timeout=setTimeout(()=>{if(active){setError('Your session took too long to restore. Reload or sign in again.');setLoading(false);}},20_000);
  const {data:subscription}=supabase.auth.onAuthStateChange((_event,next)=>{version++;if(active){clearTimeout(timeout);setSession(next);setError('');setLoading(false);}});
  void supabase.auth.getSession().then(({data,error:e})=>{if(active&&version===start){setSession(data.session);setError(e?'Your session could not be restored. Sign in again.':'');setLoading(false);}}).catch(()=>{if(active&&version===start){setError('Your session could not be restored. Reload or sign in again.');setLoading(false);}}).finally(()=>clearTimeout(timeout));
  return()=>{active=false;clearTimeout(timeout);subscription.subscription.unsubscribe();};
 },[]);
 async function logout(){const {error:e}=await requireSupabase().auth.signOut();if(e)throw new Error('Sign-out could not finish. Check your connection and retry.');clearIntent();try{sessionStorage.removeItem('irl-auth-next');sessionStorage.removeItem('irl-auth-onboarding');}catch{}setSession(null);}
 return <Context.Provider value={{session,loading,error,logout}}>{children}</Context.Provider>;
}
export function useAuth(){const context=useContext(Context);if(!context)throw new Error('AuthProvider is required.');return context;}
