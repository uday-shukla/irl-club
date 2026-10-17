import {useEffect,useRef} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {toast} from 'sonner';
import {useAuth} from './AuthProvider';
import {useClub} from '../state';
import {clearIntent,readIntent} from '../lib/auth-intent';
import type {Moment} from '../data';

export function AuthContinuation({onJoin}:{onJoin:(moment:Moment)=>void}){
 const {session}=useAuth();const {state,pending,setSaved,execute}=useClub();const location=useLocation(),navigate=useNavigate();const handled=useRef('');
 useEffect(()=>{
  if(!session||!session.user.email_confirmed_at||pending||state.memberId!==session.user.id)return;
  const params=new URLSearchParams(location.search);
  if(params.get('continue')==='join'&&location.pathname.startsWith('/moments/')){
   params.delete('continue');navigate(location.pathname+(params.size?'?'+params:''),{replace:true});const m=state.moments.find(m=>'/moments/'+m.slug===location.pathname);if(m)onJoin(m);return;
  }
  const intent=readIntent();if(!intent||intent.path!==location.pathname+location.search+location.hash)return;
  const key=intent.createdAt+':'+session.user.id;if(handled.current===key)return;handled.current=key;clearIntent();
  if(intent.kind==='join'){const m=state.moments.find(m=>m.id===intent.targetId);if(m)onJoin(m);else toast.error('That Moment is no longer public. Explore another good plan.');}
  if(intent.kind==='save'&&!state.saved.includes(intent.targetId!))void setSaved([intent.targetId!],true).then(()=>toast.success('Your plan is saved.')).catch(e=>toast.error(e.message));
  if(intent.kind==='circle'&&!state.circles.includes(intent.targetId!))void execute({type:'circle',circleId:intent.targetId,joined:true}).then(()=>toast.success('Welcome to the Circle.')).catch(e=>toast.error(e.message));
  if(intent.kind==='connection')void execute({type:'connection',momentId:intent.contextId,userId:intent.targetId,chosen:intent.chosen}).then(()=>toast.success(intent.chosen?'Your connection choice is saved.':'Your connection choice is withdrawn.')).catch(e=>toast.error(e.message));
 },[session,state,pending,location.pathname,location.search,location.hash,navigate,onJoin,setSaved,execute]);
 return null;
}
