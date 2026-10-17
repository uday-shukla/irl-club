export type QuestionKind='short_text'|'long_text'|'single_choice'|'multiple_choice'|'yes_no';
export interface Question {id:string;label:string;kind:QuestionKind;required:boolean;options:string[];position:number}
export interface MomentImage {id:string;mediaId:string;path:string;url:string;alt:string;kind:'cover'|'gallery';position:number}
export interface Moment {
 id:string;slug:string;title:string;category:string;categoryId:string;cityId:string;timezone:string;
 image:string;alt:string;images:MomentImage[];questions:Question[];date:string;time:string;endTime:string;startsAt:string;endsAt:string;
 area:string;venue:string;address:string;meetingInstructions:string;duration:string;cost:number;priceMinor:number;currency:string;
 spots:number;capacity:number;registeredCount:number;pendingCount:number;waitlistCount:number;
 label:string;description:string;story:string;included:string[];expect:string[];bring:string[];schedule:string[][];
 host:string;vibe:string;position:string;suitableFor:string;minAge:number|null;maxAge:number|null;
 status:'draft'|'published'|'full'|'cancelled'|'completed';registrationMode:'instant'|'request';waitlistEnabled:boolean;
 paymentRequired:boolean;circleId:string|null;cancellationReason:string;cancellationCutoffHours:number;
}
export interface CategoryRecord {id:string;name:string;image:string;image_media_id:string|null;image_path?:string;description:string;active:boolean;sort_order:number}
export interface City {id:string;name:string;region:string;timezone:string;active:boolean}
export const money=(n:number,currency='INR')=>n===0?'Free':new Intl.NumberFormat('en-IN',{style:'currency',currency,maximumFractionDigits:2}).format(n);
export const dateLabel=(date:string,long=false)=>new Date(date+'T12:00:00').toLocaleDateString('en-IN',{weekday:long?'long':'short',day:'numeric',month:long?'long':'short'});
export const timeLabel=(time:string)=>new Date('2000-01-01T'+time+':00').toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',hour12:true});
