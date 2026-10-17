import {useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Images} from 'lucide-react';
import {Dialog,DialogContent,DialogDescription,DialogTitle} from './ui/dialog';
import {IconButton,ImageReveal} from './design-system';
import type {MomentImage} from '../data';

export function MomentGallery({images,title}:{images:MomentImage[];title:string}){
 const [open,setOpen]=useState(false),[index,setIndex]=useState(0);const pointer=useRef<{x:number;y:number}|null>(null);
 if(!images.length)return null;const active=Math.min(index,images.length-1),photo=images[active];
 const change=(delta:number)=>setIndex(i=>(i+delta+images.length)%images.length);
 return <><button type="button" className="detail-photo-open" onClick={()=>{setIndex(0);setOpen(true);}}><Images size={17}/>View photos <span>{images.length}</span></button>
  {images.length>1&&<div className="moment-gallery container" role="region" aria-label="Moment photo gallery">{images.map((image,i)=><button type="button" key={image.id} aria-label={'View photo '+(i+1)+': '+image.alt} onClick={()=>{setIndex(i);setOpen(true);}}><ImageReveal src={image.url} alt={image.alt} sizes="(max-width: 767px) 78vw, 30vw" draggable={false}/></button>)}</div>}
  <Dialog open={open} onOpenChange={setOpen}><DialogContent className="gallery-dialog" onKeyDown={event=>{if(event.key==='ArrowRight'){event.preventDefault();change(1);}if(event.key==='ArrowLeft'){event.preventDefault();change(-1);}}}>
   <DialogTitle className="sr-only">{title} — photo gallery</DialogTitle><DialogDescription className="sr-only">Use the arrows or swipe left and right. Close to return to the Moment.</DialogDescription>
   <div className="gallery-topline"><span>{title}</span><span>{active+1} / {images.length}</span></div>
   <div className="gallery-stage" onPointerDown={event=>{pointer.current={x:event.clientX,y:event.clientY};}} onPointerUp={event=>{const start=pointer.current;pointer.current=null;if(start){const x=event.clientX-start.x,y=event.clientY-start.y;if(Math.abs(x)>48&&Math.abs(x)>Math.abs(y)*1.5)change(x<0?1:-1);}}} onPointerCancel={()=>{pointer.current=null;}}>
    <ImageReveal key={photo.id} src={photo.url} alt={photo.alt} eager sizes="100vw" draggable={false}/>
    {images.length>1&&<><IconButton label="Previous photo" className="gallery-prev" onClick={()=>change(-1)}><ChevronLeft/></IconButton><IconButton label="Next photo" className="gallery-next" onClick={()=>change(1)}><ChevronRight/></IconButton></>}
   </div><div className="gallery-caption"><p>{photo.alt}</p>{images.length>1&&<div className="gallery-dots">{images.map((p,i)=><button type="button" key={p.id} aria-label={'Go to photo '+(i+1)} aria-pressed={i===active} onClick={()=>setIndex(i)}><span/></button>)}</div>}</div>
  </DialogContent></Dialog>
 </>;
}
