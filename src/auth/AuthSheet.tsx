import {useRef,useState} from 'react';
import {useLocation,useNavigate,useSearchParams,type Location} from 'react-router-dom';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '../components/ui/dialog';
import {BrandMark,ImageReveal} from '../components/design-system';
import {useClub} from '../state';
import {clearIntent,readIntent,safeNext} from '../lib/auth-intent';
import {dateLabel} from '../data';
import {AuthForm,authTitles,type AuthMode} from './AuthPages';

const popupModes:Record<string,AuthMode>={
 '/auth/login':'login',
 '/auth/signup':'signup',
 '/auth/forgot-password':'forgot',
 '/auth/verify':'verify',
};

export default function AuthSheet({background}:{background:Location}){
 const location=useLocation(),navigate=useNavigate();const [params]=useSearchParams();const {state}=useClub();const [busy,setBusy]=useState(false);const content=useRef<HTMLDivElement>(null);
 const mode=popupModes[location.pathname]??'login';const next=safeNext(params.get('next'));const intent=readIntent();const moment=state.moments.find(m=>m.id===intent?.targetId);
 const close=()=>{if(busy)return;clearIntent();navigate(-1);};
 const finish=(destination:string)=>{if(destination===background.pathname+background.search+background.hash)navigate(-1);else navigate(destination,{replace:true});};
 return <Dialog open historyBack={false} onOpenChange={open=>{if(!open)close();}}><DialogContent ref={content} className="club-modal auth-sheet" showCloseButton={!busy} onOpenAutoFocus={event=>{event.preventDefault();content.current?.focus();}} onEscapeKeyDown={event=>{if(busy)event.preventDefault();}} onPointerDownOutside={event=>{if(busy)event.preventDefault();}}>
  <div className="auth-sheet-brand"><BrandMark/><span>IRL CLUB</span><span>GOOD PLANS. REAL PEOPLE.</span></div>
  <DialogHeader><p className="eyebrow">A LITTLE MORE REAL LIFE</p><DialogTitle>{authTitles[mode]}</DialogTitle><DialogDescription>{mode==='signup'?'Join IRL Club to discover Moments, find your Circles and make plans in real life.':intent?.kind==='join'?'Your Moment stays right here. Log in, then finish joining.':intent?.kind==='save'?'We’ll save this plan once you’re in.':intent?.kind==='circle'?'A shared interest is a good place to start.':'Your next good plan is waiting. Keep your place as you join the club.'}</DialogDescription></DialogHeader>
  {moment&&<div className="auth-context"><ImageReveal src={moment.image} alt={moment.alt}/><div><span>YOUR NEXT PLAN</span><strong>{moment.title}</strong><p>{dateLabel(moment.date)} · {moment.area}</p></div></div>}
  <AuthForm key={mode} mode={mode} next={next} onSuccess={finish} onBusyChange={setBusy} background={background}/>
 </DialogContent></Dialog>;
}
