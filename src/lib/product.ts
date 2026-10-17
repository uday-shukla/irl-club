import type {CategoryRecord,City,Moment} from '../data';
export type RegistrationStatus='pending'|'confirmed'|'waitlisted'|'declined'|'cancelled'|'attended'|'no_show';
export interface Answer {label:string;kind:string;value:unknown}
export interface Registration {id:string;momentId:string;memberId:string;name:string;email:string;status:RegistrationStatus;code:string;joinedAt:string;attendedAt:string|null;approvedAt:string|null;answers:Answer[];paymentStatus:'not_required'|'pending'|'paid'|'failed'|'refunded';cancellationReason:string;receipt:MomentReceipt;reapplicationAllowed?:boolean;reapplicationHistoryCount?:number}
export interface MomentReceipt {title:string;slug:string;startsAt:string;endsAt:string;timezone:string;area:string;venue:string;cost:number;currency:string;status:string;cancellationCutoffHours:number}
export interface ProfileData {name:string;dob:string;bio:string;area:string;interests:string[];cityId:string;avatarPath:string;avatarUrl:string;allowConnections:boolean;status:string}
export interface MemberRecord extends ProfileData {id:string;email:string;createdAt:string;suspensionReason:string;role?:string;roleActive?:boolean;emailVerifiedAt?:string|null;isOwner?:boolean}
export interface CircleRecord {id:string;name:string;text:string;category:string;categoryId:string;cityId:string;image:string;imageMediaId:string|null;memberCount:number;organizer:string;status:'active'|'archived'}
export interface MediaRecord {id:string;bucket:'moment-media'|'avatars';path:string;url:string;alt:string;size:number;mime:string;state:'ready'|'deleting'}
export interface Notice {id:string;title:string;body:string;link:string;read:boolean;createdAt:string}
export interface Report {id:string;reporter_id:string;moment_id:string|null;reported_user_id:string|null;reason:string;status:string;resolution:string;created_at:string;suspension_request_kind?:'appeal'|'support'|null}
export interface AdminRecord {user_id:string;name:string;email:string;role:string;active:boolean;permissions:string[]}
export interface Activity {id:number;actor_id:string;action:string;entity:string;entity_id:string;metadata:Record<string,unknown>;created_at:string}
export interface Connection {id:string;moment_id:string;recipient_id:string;name:string;avatarPath:string;status:'pending'|'connected'}
export interface ClubState {
 mediaError:string;memberId:string;isAdmin:boolean;isOwner:boolean;permissions:string[];permissionCatalog:{id:string;label:string}[];
 profile:ProfileData;cities:City[];categories:CategoryRecord[];moments:Moment[];plans:Registration[];registrations:Registration[];
 saved:string[];circles:string[];circleRecords:CircleRecord[];notices:Notice[];members:MemberRecord[];reports:Report[];
 activity:Activity[];media:MediaRecord[];admins:AdminRecord[];connections:Connection[];blocks:{userId:string;name:string}[];
 payments:{id:string;status:string;amount_minor:number;refunded_minor:number;currency:string;provider:string|null;registration_id:string;created_at:string}[];
 metrics:{users:number|null;revenueMinor:number|null};
 settings:{city:string;cityId:string;host:string;supportEmail:string;cancellationPolicy:string;featureFlags:{circles:boolean;connections:boolean};paymentProvider:string};
}
export type Action=Record<string,unknown>&{type:string};
export const startOfMoment=(m:Moment)=>new Date(m.startsAt).getTime();
export const endOfMoment=(m:Moment)=>new Date(m.endsAt).getTime();
export const ACTIVE_REGISTRATIONS:RegistrationStatus[]=['pending','confirmed','waitlisted','attended'];
export function slug(value:string){return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,110);}
export function eligibility(m:Pick<Moment,'startsAt'|'timezone'|'minAge'|'maxAge'>,dob:string){
 if(m.minAge===null&&m.maxAge===null)return true;
 if(!validDate(dob))return false;
 const [year,month,day]=dob.split('-').map(Number);const p=new Intl.DateTimeFormat('en-CA',{timeZone:m.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(m.startsAt));
 const get=(t:string)=>Number(p.find(x=>x.type===t)?.value);const age=get('year')-year-Number(get('month')<month||(get('month')===month&&get('day')<day));
 return (m.minAge===null||age>=m.minAge)&&(m.maxAge===null||age<=m.maxAge);
}
export function zonedInput(iso:string,timezone:string){const p=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(iso));const v=(t:string)=>p.find(x=>x.type===t)?.value??'';return `${v('year')}-${v('month')}-${v('day')}T${v('hour')}:${v('minute')}`;}
export function zonedToISO(input:string,timezone:string){
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input))throw new Error('Choose a valid date and time.');
 const [y,m,d,h,n]=input.split(/[-T:]/).map(Number);const base=Date.UTC(y,m-1,d,h,n);let candidate=base;
 for(let i=0;i<3;i++){const parts=new Intl.DateTimeFormat('en-US',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(candidate));const v=(t:string)=>Number(parts.find(x=>x.type===t)?.value);const inZone=Date.UTC(v('year'),v('month')-1,v('day'),v('hour'),v('minute'),v('second'));candidate=base-(inZone-candidate);}
 if(zonedInput(new Date(candidate).toISOString(),timezone)!==input)throw new Error('This local time is unavailable in the selected time zone.');return new Date(candidate).toISOString();
}

export function validDate(value:string){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;}
export function registrationOpen(m:Moment){return ['published','full'].includes(m.status)&&startOfMoment(m)>Date.now()&&(m.spots>0||m.waitlistEnabled)&&!m.paymentRequired&&m.cost===0;}
