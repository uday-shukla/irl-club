import {useEffect} from 'react';

export function useMobileViewport(){
 useEffect(()=>{
  const viewport=window.visualViewport;let baseline=viewport?.height??innerHeight;let frame=0;
  const update=()=>{
   cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
    const height=viewport?.height??innerHeight,top=viewport?.offsetTop??0;
    const focused=document.activeElement instanceof HTMLElement&&document.activeElement.matches('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]');
    if(!focused)baseline=height;
    const keyboard=matchMedia('(max-width: 767px)').matches&&focused&&Math.max(baseline,innerHeight)-height>120;
    document.documentElement.style.setProperty('--irl-viewport-height',height+'px');
    document.documentElement.style.setProperty('--irl-viewport-top',top+'px');
    document.documentElement.style.setProperty('--irl-keyboard-inset',Math.max(0,innerHeight-height-top)+'px');
    document.documentElement.toggleAttribute('data-keyboard-open',keyboard);
   });
  };
  update();viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);window.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update);
  return()=>{cancelAnimationFrame(frame);viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);window.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update);document.documentElement.removeAttribute('data-keyboard-open');};
 },[]);
}
