import { useEffect, useRef, useState, type ReactNode, type ComponentProps } from 'react';
import { Link,useNavigate } from 'react-router-dom';
import { Bookmark, CalendarDays, Clock3, MapPin, Plus, Check, Compass, Coffee, Palette, Leaf, Music2, Dices, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './ui/button';
import { Skeleton } from './ui/skeleton';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { useClub } from '../state';
import { dateLabel, timeLabel, money, type Moment } from '../data';
import { registrationOpen } from '../lib/product';

export { Button } from './ui/button';
export const categoryIcons = { 'All Moments':Compass, 'Food & Cafes':Coffee, Art:Palette, Outdoor:Leaf, 'Music & Culture':Music2, Games:Dices };
export function BrandMark({className=''}:{className?:string}) {
  return <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M3 11V3h8m10 0h8v8m0 10v8h-8m-10 0H3v-8" stroke="currentColor" strokeWidth="2.2"/><path d="m10 16 6-6 6 6-6 6z" fill="currentColor"/></svg>;
}
export function IconButton({label,className='',...props}:ComponentProps<typeof Button>&{label:string}) {
  return <Button type="button" variant="ghost" size="icon" aria-label={label} title={label} className={'icon-button '+className} {...props}/>;
}
export function AnimatedText({lines,className='',as='h1'}:{lines:ReactNode[];className?:string;as?:'h1'|'h2'}) {
  const Tag=as; return <Tag className={'animated-text '+className}>{lines.map((line,i)=><span className="text-clip" key={i}><span style={{'--line':i} as React.CSSProperties}>{line}</span></span>)}</Tag>;
}
export function ImageReveal({src,alt,className='',eager=false,position='center',...rest}:{src:string;alt:string;className?:string;eager?:boolean;position?:string}&Omit<ComponentProps<'img'>,'src'|'alt'>) {
  const [loaded,setLoaded]=useState(false); const [failed,setFailed]=useState(false); const ref=useRef<HTMLImageElement>(null);
  useEffect(()=>{ setFailed(false);setLoaded(!!(ref.current?.complete && ref.current.naturalWidth)); },[src]);
  return <div className={'image-reveal '+className+(loaded?' is-loaded':'')+(failed?' image-failed':'')}>
    {failed||!src ? <span className="image-fallback"><BrandMark/>Image unavailable</span> : <img ref={ref} src={src} srcSet={/^\/images\/[a-z-]+\.webp$/.test(src)?`${src.replace('.webp','-small.webp')} 720w, ${src} ${src.includes('hero')?'1920':'1280'}w`:undefined} sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 40vw" alt={alt} loading={eager?'eager':'lazy'} decoding="async" fetchPriority={eager?'high':'auto'} style={{objectPosition:position}} onLoad={()=>setLoaded(true)} onError={()=>setFailed(true)} {...rest}/>}
  </div>;
}
export function SectionHeading({label,title,description,children}:{label:string;title:ReactNode;description?:string;children?:ReactNode}) {
  return <div className="section-heading reveal"><div><p className="eyebrow">{label}</p><h2>{title}</h2>{description&&<p className="section-description">{description}</p>}</div>{children&&<div className="heading-action">{children}</div>}</div>;
}
export function FilterChip({active,children,onClick}:{active:boolean;children:ReactNode;onClick:()=>void}) {
  return <button type="button" className={'filter-chip '+(active?'is-active':'')} aria-pressed={active} onClick={onClick}>{children}</button>;
}
export function Category({name,image,caption}:{name:string;image:string;caption:string}) {
  const Icon=categoryIcons[name as keyof typeof categoryIcons]??Compass;
  return <Link to={'/discover?category='+encodeURIComponent(name)} className="category-tile"><ImageReveal src={image} alt={caption}/><span className="category-shade"/><span className="category-icon"><Icon size={20}/></span><span className="category-text"><strong>{name}</strong><span>{caption}</span></span><span className="category-plus" aria-hidden="true"><Plus size={22}/></span></Link>;
}
export function SmallAvatar({name,src,className=''}:{name:string;src?:string;className?:string}) {
  return <Avatar className={'club-avatar '+className}>{src&&<AvatarImage src={src} alt={name} referrerPolicy="no-referrer"/>}<AvatarFallback>{name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase()||'YOU'}</AvatarFallback></Avatar>;
}
export function MomentCard({moment,featured=false,onJoin,index=0}:{moment:Moment;featured?:boolean;onJoin:(m:Moment)=>void;index?:number}) {
  const navigate=useNavigate();const {state,toggleSaved,mutating}=useClub(); const saved=state.saved.includes(moment.id); const joined=state.plans.some(p=>p.momentId===moment.id&&['pending','confirmed','waitlisted','attended'].includes(p.status)); const unavailable=!registrationOpen(moment);
  return <article className={'moment-card reveal '+(featured?'featured-moment':'')} style={{'--delay':Math.min(index,3)*75+'ms'} as React.CSSProperties}>
    <div className="moment-visual">
      <Link to={'/moments/'+moment.slug} className="moment-image-link" aria-label={'Explore '+moment.title}><ImageReveal src={moment.image} alt={moment.alt} position={moment.position}/></Link>
      <Badge className="moment-category">{moment.category}</Badge>
      <IconButton label={saved?'Unsave '+moment.title:'Save '+moment.title} className={'save-button '+(saved?'is-saved':'')} aria-pressed={saved} disabled={mutating} onClick={()=>toggleSaved(moment.id)}><Bookmark size={18} fill={saved?'currentColor':'none'}/></IconButton>
      {featured&&<span className="image-caption">01 / THE WEEKEND EDIT</span>}
    </div>
    <div className="moment-body">
      <div className="moment-date"><CalendarDays size={14}/>{dateLabel(moment.date)}<span className="metadata-dot">·</span>{timeLabel(moment.time)}</div>
      <h3><Link to={'/moments/'+moment.slug}>{moment.title}</Link></h3>
      <p className="card-description">{moment.description}</p>
      <div className="moment-meta"><span><MapPin size={14}/>{moment.area}</span><span><Clock3 size={14}/>{moment.duration}</span></div>
      <div className="moment-bottom"><div className="moment-price"><strong>{money(moment.cost,moment.currency)}</strong><span>{moment.cost?'per person':'just show up'}</span></div><div className="moment-spots">{moment.spots} spots left</div>
      <Button variant="outline" className="card-join" disabled={unavailable&&!joined} onClick={()=>joined?navigate('/my-moments'):onJoin(moment)}>{joined?<><Check size={15}/>In your plans</>:<>{unavailable?'Unavailable':moment.registrationMode==='request'?'Request to join':moment.spots?'Join Moment':'Join waitlist'}<Plus size={15}/></>}</Button></div>
    </div>
  </article>;
}
export function FeaturedMoment(props:Omit<ComponentProps<typeof MomentCard>,'featured'>) {return <MomentCard {...props} featured/>;}
export function EmptyState({title,description,icon='saved',action='Explore Moments',to='/discover'}:{title:string;description:string;icon?:'saved'|'plans'|'circles'|'search';action?:string;to?:string}) {
  const Icons={saved:Bookmark,plans:CalendarDays,circles:Coffee,search:Compass};const Icon=Icons[icon];
  return <div className="empty-state"><div className="empty-icon"><Icon strokeWidth={1.2}/><span className="empty-orbit"/></div><p className="eyebrow">A LITTLE ROOM FOR SOMETHING GOOD</p><h2>{title}</h2><p>{description}</p><Button asChild className="club-button"><Link to={to}>{action}</Link></Button></div>;
}
export function LoadingState(){return <div className="moment-grid" aria-busy="true" aria-label="Loading Moments">{[0,1,2].map(i=><div className="loading-card" key={i}><Skeleton className="loading-image"/><Skeleton className="loading-title"/><Skeleton className="loading-line"/><Skeleton className="loading-line short"/></div>)}</div>;}
export function ErrorState({kind='404',onRetry}:{kind?:string;onRetry?:()=>void}) {
  const messages:Record<string,[string,string,string]>={
    '404':['A little off the map.','This page seems to have wandered off. Your next good plan is still out there.','404 / PAGE NOT FOUND'],
    network:['Let’s reconnect.','We couldn’t load the latest Moments. Check your connection and try again.','CONNECTION INTERRUPTED'],
    unauthorized:['This one needs an introduction.','The hosting workspace is available to the organizer team. You can keep exploring the club.','HOSTING TEAM ACCESS'],
    'expired-session':['Pick up where you left off.','Your session has ended. Return to discovery to keep exploring.','SESSION ENDED'],
    unavailable:['This Moment has moved on.','It may have filled up or been taken off the calendar. There’s another good plan waiting.','MOMENT UNAVAILABLE'],
    'server-error':['A pause, not an ending.','Something went wrong on our side. Give it another try in a moment.','SOMETHING WENT WRONG'],
  };
  const [title,description,label]=messages[kind]??messages['404'];
  return <div className="error-state page-shell"><div className="error-symbol">{kind==='404'?<span>404</span>:<AlertCircle size={64} strokeWidth={1}/>}</div><p className="eyebrow">{label}</p><h1>{title}</h1><p>{description}</p><div className="error-actions">{onRetry&&<Button className="club-button" onClick={onRetry}><RefreshCw size={16}/>Try again</Button>}<Button asChild variant={onRetry?'outline':'default'} className="club-button"><Link to="/discover">Explore Moments</Link></Button></div></div>;
}
export function PageTransition({children,pageKey}:{children:ReactNode;pageKey:string}) {
  return <div className="page-transition" key={pageKey}>{children}</div>;
}
