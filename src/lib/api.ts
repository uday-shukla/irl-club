import {z} from 'zod';
import {setMediaScope,signedMedia} from './media-access';
import {requireSupabase,safeError} from './supabase';
import type {Moment,City,CategoryRecord,Question,MomentImage} from '../data';
import type {Action,ClubState,Registration,ProfileData} from './product';
import {zonedInput} from './product';
type Row=Record<string,unknown>;
const row=(v:unknown):Row=>v&&typeof v==='object'&&!Array.isArray(v)?v as Row:{};
const rows=(v:unknown):Row[]=>Array.isArray(v)?v.map(row):[];
const strings=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[];
const str=(v:unknown)=>typeof v==='string'?v:'';
const num=(v:unknown)=>typeof v==='number'?v:Number(v)||0;
export function profileFrom(v:unknown):ProfileData{const p=row(v);return {name:str(p.display_name),dob:str(p.birth_date),bio:str(p.bio),area:str(p.approximate_area),interests:strings(p.interests),cityId:str(p.city_id),avatarPath:str(p.avatar_path),avatarUrl:'',allowConnections:!!p.allow_connections,status:str(p.status)||'active'};}
export function registrationFrom(v:unknown):Registration{const r=row(v),receipt=row(r.moment_snapshot);return {id:str(r.id),momentId:str(r.moment_id),memberId:str(r.user_id),name:str(r.name),email:str(r.email),status:r.status as Registration['status'],code:str(r.code),joinedAt:str(r.registered_at),attendedAt:str(r.attended_at)||null,approvedAt:str(r.approved_at)||null,paymentStatus:(str(r.payment_status)||'not_required') as Registration['paymentStatus'],cancellationReason:str(r.cancellation_reason),reapplicationAllowed:r.reapplication_allowed===true,reapplicationHistoryCount:num(r.reapplication_history_count),receipt:{title:str(receipt.title)||'Your previous Moment',slug:str(receipt.slug),startsAt:str(receipt.startsAt),endsAt:str(receipt.endsAt),timezone:str(receipt.timezone)||'Asia/Kolkata',area:str(receipt.area),venue:str(receipt.venue),cost:num(receipt.cost),currency:str(receipt.currency)||'INR',status:str(receipt.status)||'unavailable',cancellationCutoffHours:num(receipt.cancellationCutoffHours)},answers:rows(r.answers).map(a=>({label:str(a.question_label),kind:str(a.question_kind),value:a.answer}))};}
export function adaptState(value:unknown):ClubState{
 const parsed=z.object({moments:z.array(z.unknown()),registrations:z.array(z.unknown()),cities:z.array(z.unknown()),categories:z.array(z.unknown()),settings:z.record(z.string(),z.unknown())}).passthrough().safeParse(value);
 if(!parsed.success)throw new Error('The club information could not load. Retry, or ask the owner to check the database setup.');
 const d=parsed.data;
 const cities=rows(d.cities) as unknown as City[];const categories=rows(d.categories) as unknown as CategoryRecord[];const s=row(d.settings);const selected=cities.find(c=>c.id===str(d.selectedCity))??cities.find(c=>c.id===str(s.city_id));
 const moments:Moment[]=rows(d.moments).map(m=>{
  const timezone=str(m.timezone)||cities.find(c=>c.id===m.city_id)?.timezone||'Asia/Kolkata';const start=str(m.starts_at),end=str(m.ends_at);const local=zonedInput(start,timezone),localEnd=zonedInput(end,timezone);
  const images=rows(m.images).map(i=>({id:str(i.id),mediaId:str(i.media_id),path:str(i.path),url:'',alt:str(i.alt),kind:i.kind as MomentImage['kind'],position:num(i.position)}));const cover=images.find(i=>i.kind==='cover');const location=row(m.location);
  return {id:str(m.id),slug:str(m.slug),title:str(m.title),category:str(m.category_name),categoryId:str(m.category_id),cityId:str(m.city_id),timezone,image:cover?.url??'',alt:cover?.alt??'',images,questions:rows(m.questions) as unknown as Question[],startsAt:start,endsAt:end,date:local.slice(0,10),time:local.slice(11,16),endTime:localEnd.slice(11,16),area:str(m.approximate_area),venue:str(m.venue_name),address:str(location.address),meetingInstructions:str(location.meeting_instructions),duration:((new Date(end).getTime()-new Date(start).getTime())/3600000).toLocaleString('en-IN',{maximumFractionDigits:1})+' hours',priceMinor:num(m.price_minor),cost:num(m.price_minor)/100,currency:str(m.currency),capacity:num(m.capacity),registeredCount:num(m.registered_count),pendingCount:num(m.pending_count),waitlistCount:num(m.waitlist_count),spots:m.status==='full'?0:Math.max(0,num(m.capacity)-num(m.registered_count)),label:'THE CLUB EDIT',description:str(m.description),story:str(m.story),included:strings(m.what_you_do),expect:strings(m.what_to_expect),bring:strings(m.what_to_bring),schedule:[],host:str(m.organizer),vibe:str(m.suitable_for),position:'center',suitableFor:str(m.suitable_for),minAge:m.minimum_age===null?null:num(m.minimum_age),maxAge:m.maximum_age===null?null:num(m.maximum_age),status:m.status as Moment['status'],registrationMode:m.registration_mode as Moment['registrationMode'],waitlistEnabled:!!m.waitlist_enabled,paymentRequired:!!m.payment_required,circleId:str(m.circle_id)||null,cancellationReason:str(m.cancellation_reason),cancellationCutoffHours:num(m.cancellation_cutoff_hours)};
 });
 const registrations=rows(d.registrations).map(registrationFrom);const memberId=str(d.memberId);const flags=row(s.feature_flags);
 return {mediaError:'',memberId,isAdmin:!!d.isAdmin,isOwner:!!d.isOwner,permissions:strings(d.permissions),permissionCatalog:rows(d.permissionCatalog) as unknown as ClubState['permissionCatalog'],profile:profileFrom(d.profile),cities,categories,moments,registrations,plans:registrations.filter(r=>r.memberId===memberId),saved:strings(d.saved),circles:strings(d.circleMemberships),circleRecords:rows(d.circles).map(c=>({id:str(c.id),name:str(c.name),text:str(c.description),category:str(c.category_name),categoryId:str(c.category_id),cityId:str(c.city_id),image:'',imageMediaId:str(c.image_media_id)||null,memberCount:num(c.member_count),organizer:str(c.organizer),status:c.status as 'active'|'archived'})),notices:rows(d.notifications).map(n=>({id:str(n.id),title:str(n.title),body:str(n.body),link:str(n.link),read:!!n.read_at,createdAt:str(n.created_at)})),members:rows(d.members).map(p=>({...profileFrom(p),id:str(p.id),email:str(p.email),createdAt:str(p.created_at),suspensionReason:str(p.suspension_reason),role:str(p.role),roleActive:p.role_active===true,emailVerifiedAt:str(p.email_confirmed_at)||null,isOwner:p.is_owner===true})),reports:rows(d.reports) as unknown as ClubState['reports'],activity:rows(d.activity) as unknown as ClubState['activity'],media:rows(d.media).map(m=>({id:str(m.id),bucket:m.bucket as 'moment-media'|'avatars',path:str(m.path),url:'',alt:str(m.alt),size:num(m.size_bytes),mime:str(m.mime_type),state:m.state as 'ready'|'deleting'})),admins:rows(d.admins) as unknown as ClubState['admins'],connections:rows(d.connections) as unknown as ClubState['connections'],blocks:rows(d.blocks) as unknown as ClubState['blocks'],payments:rows(d.payments) as unknown as ClubState['payments'],metrics:{users:row(d.metrics).users===null?null:num(row(d.metrics).users),revenueMinor:row(d.metrics).revenueMinor===null?null:num(row(d.metrics).revenueMinor)},settings:{city:selected?.name??'',cityId:selected?.id??'',host:str(s.default_host),supportEmail:str(s.support_email),cancellationPolicy:str(s.cancellation_policy),featureFlags:{circles:flags.circles===true,connections:flags.connections===true},paymentProvider:str(s.payment_provider)}};
}
export async function readClub(cityId:string){
 const {data,error}=await requireSupabase().rpc('irl_bootstrap',{p_city_id:cityId||null});if(error)throw new Error(safeError(error));
 const state=adaptState(data);const raw=row(data);const circles=rows(raw.circles);const categories=rows(raw.categories);
 setMediaScope([state.memberId||'anon',state.profile.status,...state.permissions.slice().sort()].join(':'));
 const paths=[...state.moments.flatMap(m=>m.images.map(i=>i.path)),...circles.map(c=>str(c.image_path)),...categories.map(c=>str(c.image_path)),...state.media.filter(m=>m.bucket==='moment-media').map(m=>m.path)];
 const avatars=[state.profile.avatarPath,...state.members.map(m=>m.avatarPath),...state.media.filter(m=>m.bucket==='avatars').map(m=>m.path)];
 const results=await Promise.allSettled([signedMedia('moment-media',paths),signedMedia('avatars',avatars)]);
 const photos=results[0].status==='fulfilled'?results[0].value:new Map<string,string>();const privatePhotos=results[1].status==='fulfilled'?results[1].value:new Map<string,string>();
 if(results.some(r=>r.status==='rejected'))state.mediaError='Some photos could not load. Retry to refresh access.';
 state.moments.forEach(m=>{m.images.forEach(i=>i.url=photos.get(i.path)??'');m.image=m.images.find(i=>i.kind==='cover')?.url??'';});
 state.circleRecords.forEach(c=>c.image=photos.get(str(circles.find(x=>x.id===c.id)?.image_path))??'');
 state.categories.forEach(c=>{if(c.image_media_id)c.image=photos.get(str(categories.find(x=>x.id===c.id)?.image_path))??'';});
 state.media.forEach(m=>m.url=(m.bucket==='avatars'?privatePhotos:photos).get(m.path)??'');
 state.profile.avatarUrl=privatePhotos.get(state.profile.avatarPath)??'';
 state.members.forEach(m=>m.avatarUrl=privatePhotos.get(m.avatarPath)??'');
 return state;
}
export async function action(a:Action){const {data,error}=await requireSupabase().rpc('irl_action',{p_action:a});if(error)throw new Error(safeError(error));return row(data);}
export async function peers(momentId:string){
 const client=requireSupabase();const {data,error}=await client.rpc('irl_peers',{p_moment:momentId});if(error)throw new Error(safeError(error));
 const people=rows(data) as unknown as {id:string;name:string;avatarPath:string;chosen:boolean;mutual:boolean}[];
 const paths=[...new Set(people.map(p=>p.avatarPath).filter(Boolean))];
 const urls=await signedMedia('avatars',paths);
 return people.map(p=>({...p,avatarUrl:urls.get(p.avatarPath)??''}));
}
