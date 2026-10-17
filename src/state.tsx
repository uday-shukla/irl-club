import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {useLocation,useNavigate} from 'react-router-dom';
import {toast} from 'sonner';
import {useAuth} from './auth/AuthProvider';
import {action,readClub,registrationFrom} from './lib/api';
import {clearMediaCache} from './lib/media-access';
import {configured} from './lib/supabase';
import {rememberIntent,type AuthIntent} from './lib/auth-intent';
import {startOfMoment,type Action,type ClubState,type ProfileData,type Registration} from './lib/product';
export type {ProfileData,ClubState} from './lib/product';
// This is an empty loading shape, never a fabricated server response.
const EMPTY:ClubState={mediaError:'',memberId:'',isAdmin:false,isOwner:false,permissions:[],permissionCatalog:[],profile:{name:'',dob:'',bio:'',area:'',interests:[],cityId:'',avatarPath:'',avatarUrl:'',allowConnections:false,status:'active'},cities:[],categories:[],moments:[],plans:[],registrations:[],saved:[],circles:[],circleRecords:[],notices:[],members:[],reports:[],activity:[],media:[],admins:[],connections:[],blocks:[],payments:[],metrics:{users:null,revenueMinor:null},settings:{city:'',cityId:'',host:'',supportEmail:'',cancellationPolicy:'',featureFlags:{circles:false,connections:false},paymentProvider:'unconfigured'}};
type Value={requestAuth:(intent:AuthIntent,mode?:'login'|'signup')=>void;mutating:boolean;state:ClubState;pending:boolean;hydrated:boolean;error:Error|null;refresh:()=>Promise<unknown>;execute:(a:Action)=>Promise<Record<string,unknown>>;toggleSaved:(id:string)=>void;setSaved:(ids:string[],saved:boolean)=>Promise<void>;toggleCircle:(id:string)=>void;cancelPlan:(id:string)=>Promise<void>;addPlan:(id:string,answers:Record<string,unknown>,accepted:boolean)=>Promise<Registration>;updateProfile:(p:ProfileData)=>Promise<void>;cityId:string;setCityId:(id:string)=>void;can:(permission:string)=>boolean};
const Context=createContext<Value|null>(null);
export function ClubProvider({children}:{children:ReactNode}){
 const {session,loading}=useAuth();const client=useQueryClient();const navigate=useNavigate();const location=useLocation();const [cityId,setCityId]=useState('');
 const [mutating,setMutating]=useState(0);
 const uid=session?.user.id??'anon';const key=['club',uid,cityId];
 const query=useQuery({queryKey:key,queryFn:()=>readClub(cityId),enabled:configured&&!loading,refetchOnWindowFocus:true,refetchInterval:30_000,retry:1});
 const currentUid=useRef(uid);currentUid.current=uid;const previous=useRef(uid);useEffect(()=>{if(previous.current!==uid){clearMediaCache();void client.cancelQueries({queryKey:['club',previous.current]});client.removeQueries({queryKey:['club',previous.current]});void client.cancelQueries({queryKey:['admin-management',previous.current]});client.removeQueries({queryKey:['admin-management',previous.current]});client.removeQueries({queryKey:['peers']});previous.current=uid;}},[uid,client]);
 const state=query.data??EMPTY;
 const queue=useRef<Promise<unknown>>(Promise.resolve());
 function requestAuth(intent:AuthIntent,mode:'login'|'signup'='login'){const value=rememberIntent(intent);navigate('/auth/'+mode+'?next='+encodeURIComponent(value.path),{state:{backgroundLocation:location}});}
 function requireLogin(a:Action){if(!session){const path=location.pathname+location.search;if(a.type==='connection'&&typeof a.userId==='string'&&typeof a.momentId==='string')requestAuth({kind:'connection',targetId:a.userId,contextId:a.momentId,chosen:a.chosen!==false,path});else requestAuth({kind:'path',path});throw new Error('Log in to continue.');}}
 function execute(a:Action){requireLogin(a);setMutating(n=>n+1);const operation=queue.current.catch(()=>{}).then(async()=>{if(currentUid.current!==uid)throw new Error('Your session changed. Please retry from your current account.');const result=await action(a);await client.invalidateQueries({queryKey:['club',uid]});await client.invalidateQueries({queryKey:['peers']});await client.invalidateQueries({queryKey:['admin-management',uid]});return result;});queue.current=operation;return operation.finally(()=>setMutating(n=>Math.max(0,n-1)));}
 async function setSaved(ids:string[],saved:boolean){await execute({type:'save',ids,saved});}
 function toggleSaved(id:string){if(mutating)return;if(!session){requestAuth({kind:'save',targetId:id,path:location.pathname+location.search});return;}const saved=state.saved.includes(id);void setSaved([id],!saved).then(()=>toast.success(saved?'Moment removed from Saved':'A good plan, saved for later')).catch(e=>toast.error(e.message));}
 const value:Value={requestAuth,mutating:mutating>0,state,pending:query.isPending||loading,hydrated:!!query.data,error:query.error,refresh:query.refetch,execute,toggleSaved,setSaved,cityId,setCityId,can:p=>state.permissions.includes(p),toggleCircle:id=>{if(mutating)return;if(!session){requestAuth({kind:'circle',targetId:id,path:'/circles/'+id});return;}void execute({type:'circle',circleId:id,joined:!state.circles.includes(id)}).then(()=>toast.success(state.circles.includes(id)?'You left this Circle':'Welcome to the Circle')).catch(e=>toast.error(e.message));},cancelPlan:async id=>{await execute({type:'cancel-plan',momentId:id});toast.success('Registration cancelled');},addPlan:async(id,answers,accepted)=>registrationFrom((await execute({type:'join',momentId:id,answers,accepted})).registration),updateProfile:async profile=>{await execute({type:'profile',profile});toast.success('Profile saved');}};
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useClub(){const c=useContext(Context);if(!c)throw new Error('ClubProvider is required.');return c;}
export function useMoments(){const {state,pending,error,refresh}=useClub();return {data:state.moments.filter(m=>['published','full'].includes(m.status)&&startOfMoment(m)>Date.now()&&m.cityId===state.settings.cityId),isPending:pending,isError:!!error,refetch:refresh};}
