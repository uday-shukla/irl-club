import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Coffee, Compass, Play, Sun, MapPin, Plus, ShieldCheck, Users, HeartHandshake } from 'lucide-react';
import { AnimatedText, BrandMark, Button, Category, FeaturedMoment, FilterChip, ImageReveal, MomentCard, SectionHeading, categoryIcons } from '../components/design-system';
import { timeLabel,type Moment } from '../data';
import type { InfoPage } from '../components/overlays';
import { useMoments, useClub } from '../state';

export default function Home({onJoin,onInfo}:{onJoin:(m:Moment)=>void;onInfo:(p:InfoPage)=>void}) {
  const [category,setCategory]=useState('All Moments');const hero=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!window.matchMedia('(hover: hover) and (pointer: fine)').matches||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let frame=0; const onScroll=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;if(hero.current&&window.scrollY<hero.current.offsetHeight)hero.current.style.setProperty('--hero-y',Math.min(window.scrollY*.075,55)+'px');});};
    window.addEventListener('scroll',onScroll,{passive:true});return()=>{window.removeEventListener('scroll',onScroll);cancelAnimationFrame(frame);};
  },[]);
  const {state}=useClub();const CATEGORIES=['All Moments',...state.categories.filter(c=>c.active).map(c=>c.name)];const {data,isPending,isError,refetch}=useMoments();const feature=[...data].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time))[0];const selected=data.filter(m=>category==='All Moments'||m.category===category).slice(0,3);
  return <>
    <section className="hero" ref={hero}>
      <div className="hero-image"><ImageReveal src="/images/hero.webp" alt="A group of friends with their arms around each other, watching the sunset from a city rooftop" eager sizes="(max-width: 640px) 100vw, 80vw"/><div className="hero-shade"/></div>
      <div className="hero-atmosphere" aria-hidden="true"/>
      <div className="hero-content container"><p className="hero-eyebrow"><span className="tiny-mark"/>GOOD PLANS. REAL PEOPLE.</p>
        <AnimatedText className="hero-title" lines={['Your next',<>favorite <em>memory</em></>,'starts here.']}/>
        <p className="hero-description">Discover things to do, meet people through shared experiences, and make your city feel a little more alive.</p>
        <div className="hero-actions"><Button asChild className="club-button hero-primary"><Link to="/discover">Explore Moments<Compass size={18}/></Link></Button><a className="hero-secondary" href="#how-it-works"><span className="play-circle"><Play size={12} fill="currentColor"/></span>How IRL Works</a></div>
        <div className="hero-footnote"><span className="overlapping-marks"><BrandMark/><Coffee size={17}/><Sun size={17}/></span><span>Come solo. Bring a friend.<br/><strong>There’s a place for you.</strong></span></div>
      </div>
      <Link to={feature?'/moments/'+feature.slug:'/discover'} className="hero-memory"><span className="memory-label"><Sun size={14}/> THE CLUB EDIT</span><strong>{feature?.title||'Find your next good plan'}</strong><span className="memory-meta"><MapPin size={13}/>{feature?.area||'Your city'}<span>{feature?new Date(feature.date+'T12:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short'}).toUpperCase()+' · '+timeLabel(feature.time).toUpperCase():'A LITTLE MORE OUT THERE'}</span></span><span className="memory-plus"><Plus size={19}/></span></Link>
      <div className="hero-bottom container"><span><span className="hero-coordinate">ONE CITY. MANY GOOD PLANS.</span>STARTING IN {state.settings.city.toUpperCase()||'YOUR CITY'}</span><span className="scroll-cue">A LITTLE LESS SCROLLING<span className="scroll-line"/></span><span className="hero-volume"><span/><span/><span/><span/>MORE LIVING</span></div>
    </section>

    <div className="values-ribbon"><div className="container"><span><Users size={16}/>Small groups, real connections</span><span><Coffee size={16}/>Shared interests, easy hellos</span><span><ShieldCheck size={16}/>Hosted, from start to finish</span><span className="ribbon-age">YOUR PACE. YOUR PEOPLE.</span></div></div>

    <section className="manifesto section container">
      <div className="manifesto-intro reveal"><p className="eyebrow">LIFE HAPPENS OFFLINE</p><h2>More “you had<br/>to be there.”<br/><span>Less “I wish I went.”</span></h2></div>
      <div className="manifesto-detail reveal"><div className="manifesto-photo"><ImageReveal src="/images/picnic.webp" alt="Friends sitting together on a picnic blanket in the late-afternoon sunshine"/><span className="photo-note">THE KIND OF AFTERNOON YOU REMEMBER.</span></div><p>It’s easy to stay connected.<br/>It’s harder to actually <em>make a plan.</em></p><p className="muted">We’re making that part simpler. A good thing to do. A small group to do it with. A real reason to step outside.</p></div>
    </section>

    <section className="moments-section section container" id="moments">
      <SectionHeading label="THE CLUB EDIT / GOOD PLANS AHEAD" title={<>Find your<br/><em>kind of out.</em></>} description="A few good reasons to close your laptop."><Link to="/discover" className="text-link">Explore all Moments<span className="link-plus"><Plus size={17}/></span></Link></SectionHeading>
      <div className="category-filters reveal" aria-label="Filter featured Moments">{CATEGORIES.map(c=>{const Icon=categoryIcons[c as keyof typeof categoryIcons]??Compass;return <FilterChip key={c} active={category===c} onClick={()=>setCategory(c)}><Icon size={15}/>{c}</FilterChip>;})}</div>
      <div className={'curated-grid '+(selected.length===1?'single-selection':selected.length===0?'no-selection':'')} key={category}>{selected.map((m,i)=>i===0?<FeaturedMoment key={m.id} moment={m} onJoin={onJoin} index={i}/>:<MomentCard key={m.id} moment={m} onJoin={onJoin} index={i}/>)}</div>
      {isError?<div className="moment-empty-note" role="alert">Moments could not load. <button className="text-link" onClick={()=>void refetch()}>Try again</button></div>:isPending?<p className="moment-empty-note" role="status">Loading the next good plans…</p>:selected.length===0&&<p className="moment-empty-note">Good plans are taking shape. Check back for the first real Moments in your city.</p>}<div className="moment-section-foot"><p>Plans for people who’d rather be there.</p><Button asChild variant="outline" className="club-button"><Link to="/discover">Find your next Moment<Compass size={16}/></Link></Button></div>
    </section>

    <section className="how-section section" id="how-it-works"><div className="container"><SectionHeading label="LESS OVERTHINKING. MORE SHOWING UP." title={<>A good story<br/>starts with a <em>small yes.</em></>} description="You don’t need a big plan. Just a place to start."/>
      <div className="steps-grid" tabIndex={0} role="group" aria-label="How IRL works">{[
        ['01','Discover','Find a Moment that feels like you. Or one that feels a little different.'],
        ['02','Join','Choose your plan. Know the time, place, cost, and what to expect.'],
        ['03','Attend','Show up. Your host will help the first hello happen naturally.'],
        ['04','Connect','Share an experience. Let the conversation take care of itself.'],
        ['05','Return','Find your Circle. Make a good thing part of your routine.'],
      ].map(([n,title,text],i)=><div className="step reveal" key={n} style={{'--delay':i*70+'ms'} as React.CSSProperties}><span className="step-number">{n}</span><div className="step-top"><h3>{title}</h3><span className="step-dot"/></div><p>{text}</p></div>)}</div><div className="how-note"><BrandMark/><p>Meeting people feels different when you’re doing something together.</p></div>
    </div></section>

    <section className="categories-section section container"><SectionHeading label="THERE’S MORE THAN ONE WAY TO GET OUT" title={<>Follow your<br/><em>curiosity.</em></>} description="Your comfort zone. And the good stuff just outside it."/>
      <div className="category-grid reveal">{state.categories.filter(c=>c.active).slice(0,6).map(c=><Category key={c.id} name={c.name} image={c.image} caption={c.description}/>)}</div>
    </section>

    <section className="experience-section"><ImageReveal src="/images/city.webp" alt="Three friends laughing and talking while walking through the city" className="experience-image"/><div className="experience-shade"/><div className="experience-content container reveal"><p className="eyebrow">THIS IS WHAT WE’RE HERE FOR</p><h2>Come for the plan.<br/>Stay for <em>the people.</em></h2><p>A familiar face in a new city.<br/>A Sunday you actually look forward to.<br/>A story that doesn’t start with a screen.</p><Button asChild variant="outline" className="club-button light-outline"><Link to={state.settings.featureFlags.circles&&state.circleRecords.length?'/circles':'/discover'}>{state.settings.featureFlags.circles&&state.circleRecords.length?'Meet the Circles':'Explore Moments'}<Users size={17}/></Link></Button></div><span className="experience-caption">REAL LIFE. A LITTLE MORE OFTEN.</span></section>

    <section className="safety-section section container"><div className="safety-heading reveal"><p className="eyebrow">GOOD TIMES START WITH FEELING GOOD</p><h2>Your kind of people.<br/><em>Your own pace.</em></h2><p>You don’t have to be the loudest person in the room.<br/>You just have to feel welcome in it.</p><button className="text-link" onClick={()=>onInfo('safety')}>A little more about feeling at ease<Plus size={17}/></button></div><div className="safety-points reveal"><div><ShieldCheck/><h3>Someone to say hello to.</h3><p>Hosted Moments are designed to make arriving on your own feel easier.</p></div><div><Users/><h3>Small groups. Clear plans.</h3><p>Know the group size, cost, timing, and what’s included before you join.</p></div><div><HeartHandshake/><h3>Respect, without exceptions.</h3><p>Shared interests bring us together. The Club code sets the ground rules.</p></div></div></section>

    <section className="final-cta section container reveal"><span className="cta-emblem"><BrandMark/></span><p className="eyebrow">YOUR CITY IS WAITING</p><h2>Make room<br/>for <em>real life.</em></h2><p>Your next favorite memory starts with showing up.</p><Button asChild className="club-button"><Link to="/discover">Explore Moments<Compass size={18}/></Link></Button><span className="cta-small">Less scrolling. More stories.</span></section>
  </>;
}
