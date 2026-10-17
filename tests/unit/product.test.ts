import {describe,it,expect} from 'vitest';
import {eligibility,validDate,zonedInput,zonedToISO,slug} from '../../src/lib/product';
import {discover,type DiscoveryFilters} from '../../src/lib/discovery';
import type {Moment} from '../../src/data';
const event={startsAt:'2026-10-04T19:00:00Z',timezone:'Asia/Kolkata',minAge:18,maxAge:26};
describe('private age eligibility on the city-local Moment date',()=>{
 it('uses the birthday at the event date, including India’s midnight boundary',()=>{expect(eligibility(event,'2008-10-05')).toBe(true);expect(eligibility(event,'2008-10-06')).toBe(false);});
 it('has no global age restriction',()=>{expect(eligibility({...event,minAge:null,maxAge:null},'')).toBe(true);expect(eligibility({...event,minAge:null,maxAge:null},'1980-01-01')).toBe(true);});
 it('rejects missing DOB only for age-restricted Moments',()=>{expect(eligibility(event,'')).toBe(false);expect(eligibility({...event,maxAge:null},'1980-01-01')).toBe(true);});
});
describe('host scheduling in configured IANA time zones',()=>{
 it('round-trips Agra’s half-hour offset',()=>{expect(zonedToISO('2026-10-05T00:30','Asia/Kolkata')).toBe('2026-10-04T19:00:00.000Z');expect(zonedInput('2026-10-04T19:00:00Z','Asia/Kolkata')).toBe('2026-10-05T00:30');});
 it('rejects impossible dates and daylight-saving gaps',()=>{expect(()=>zonedToISO('2026-02-30T12:00','Asia/Kolkata')).toThrow();expect(()=>zonedToISO('2026-03-08T02:30','America/New_York')).toThrow();});
 it('makes descriptive safe URL slugs',()=>{expect(slug('Café & Camera / Walk!')).toBe('cafe-camera-walk');});
});
const defaults:DiscoveryFilters={query:'',category:'all',date:'any',time:'any',area:'all',budget:'any',group:'any',availability:'any',eligibleOnly:false};
const moments=[{id:'a',title:'Camera Walk',description:'A riverside plan',categoryId:'photography',category:'Photography',area:'Tajganj',time:'08:00',date:'2026-10-05',startsAt:'2026-10-05T02:30:00Z',timezone:'Asia/Kolkata',cost:0,capacity:8,spots:3,waitlistEnabled:true,minAge:null,maxAge:null},{id:'b',title:'Coffee Club',description:'An easy hello',categoryId:'coffee',category:'Coffee',area:'Kamla Nagar',time:'18:00',date:'2026-10-06',startsAt:'2026-10-06T12:30:00Z',timezone:'Asia/Kolkata',cost:300,capacity:15,spots:0,waitlistEnabled:true,minAge:21,maxAge:null}] as Moment[];
describe('deterministic discovery',()=>{
 it('combines all seven filters instead of displaying inert controls',()=>{expect(discover(moments,{...defaults,query:'camera riverside',category:'photography',date:'2026-10-05',time:'morning',area:'Tajganj',budget:'free',group:'8',availability:'spots'},'').map(m=>m.id)).toEqual(['a']);});
 it('uses private eligibility and interest sorting without generating people',()=>{expect(discover(moments,{...defaults,eligibleOnly:true},'2010-01-01').map(m=>m.id)).toEqual(['a']);expect(discover(moments,defaults,'',['coffee']).map(m=>m.id)).toEqual(['b','a']);});
 it('returns honest zero results',()=>{expect(discover(moments,{...defaults,area:'Nonexistent'},'')).toEqual([]);});
});

it('rejects impossible DOB values in eligibility and private profile validation',()=>{for(const date of ['2008-02-30','2008-13-01','2008-00-01']){expect(validDate(date)).toBe(false);expect(eligibility(event,date)).toBe(false);}expect(validDate('2008-02-29')).toBe(true);});
