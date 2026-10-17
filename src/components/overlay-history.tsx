import {useEffect,useRef,type ReactNode} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';

// Router-owned overlay entries let Back dismiss a sheet before leaving its page.
// Check the committed history entry before popping: Apply may already have
// replaced it with a new URL, and a busy form may refuse dismissal.
export function OverlayHistory({open,onOpenChange,children}:{open:boolean;onOpenChange?:(open:boolean)=>void;children:ReactNode}){
 const location=useLocation(),navigate=useNavigate();const id=useRef('irl-overlay-'+crypto.randomUUID());
 const registered=useRef(false),acknowledged=useRef(false),mounted=useRef(true),popping=useRef(false);
 const current=useRef({open,location,onOpenChange});current.current={open,location,onOpenChange};
 const tracked=Array.isArray(location.state?.irlOverlays)&&location.state.irlOverlays.includes(id.current);
 const popCurrent=()=>{
  const stack=window.history.state?.usr?.irlOverlays;
  if(!popping.current&&Array.isArray(stack)&&stack.at(-1)===id.current){popping.current=true;navigate(-1);}
 };
 useEffect(()=>{
  mounted.current=true;
  return()=>{mounted.current=false;setTimeout(()=>{if(!mounted.current)popCurrent();},0);};
 },[navigate]);
 useEffect(()=>{
  const push=()=>{const l=current.current.location;const previous=Array.isArray(l.state?.irlOverlays)?l.state.irlOverlays:[];acknowledged.current=false;popping.current=false;navigate(l.pathname+l.search+l.hash,{state:{...l.state,irlOverlays:[...previous.filter((v:string)=>v!==id.current),id.current]},preventScrollReset:true});};
  if(!open){if(registered.current)setTimeout(popCurrent,0);registered.current=false;acknowledged.current=false;return;}
  if(!registered.current){registered.current=true;push();return;}
  if(tracked){acknowledged.current=true;return;}
  // Observe the pushed entry before treating its absence as Back.
  if(acknowledged.current){current.current.onOpenChange?.(false);const timeout=setTimeout(()=>{if(current.current.open&&registered.current)push();},80);return()=>clearTimeout(timeout);}
 },[open,tracked,navigate]);
 return <>{children}</>;
}
