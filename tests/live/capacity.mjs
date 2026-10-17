// Optional LIVE verification. Never add session tokens to VITE_ variables or commit them.
// Run only on your own isolated staging project; this intentionally joins/approves real records.
import assert from 'node:assert/strict';
import {isPublicSupabaseKey,validProjectUrl} from '../../src/lib/environment.ts';
async function main(){
process.loadEnvFile('.env.live');
const url=process.env.LIVE_SUPABASE_URL,key=process.env.LIVE_PUBLIC_KEY,id=process.env.LIVE_MOMENT_ID;
assert.ok(validProjectUrl(url)&&isPublicSupabaseKey(key),'Set the staging project URL and public key in .env.live.');
assert.match(id??'',/^[a-f0-9-]{36}$/,'Set an existing staging Moment UUID.');
const mode=process.env.LIVE_MODE??'join';assert.ok(['join','approve'].includes(mode));
const tokens=(process.env.LIVE_MEMBER_TOKENS??'').split(',').map(x=>x.trim()).filter(Boolean);
assert.ok(tokens.length>=2&&tokens.length<=10,'Use 2–10 independent verified staging member sessions.');
const identities=tokens.map(token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).sub);
assert.equal(new Set(identities).size,tokens.length,'Use independent members, not copies of one session.');
async function rpc(name,payload,token=key){const response=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30_000)});const result=await response.json();if(!response.ok)throw Object.assign(new Error(result.message??'RPC rejected the request.'),{code:result.code??''});return result;}
const before=await rpc('irl_bootstrap',{p_city_id:null},tokens[0]);const moment=before.moments.find(m=>m.id===id);
assert.ok(moment,'Moment must be visible in the first member’s selected city.');
assert.equal(moment.capacity-moment.registered_count,1,'Prepare exactly one remaining seat, then run this check.');
const waitlist=moment.waitlist_enabled;
let responses;
if(mode==='join'){
 assert.equal(moment.registration_mode,'instant','Use Instant Join for join mode.');
 const answers=JSON.parse(process.env.LIVE_ANSWERS_JSON??'{}');
 responses=await Promise.allSettled(tokens.map(token=>rpc('irl_action',{p_action:{type:'join',momentId:id,answers,accepted:true}},token)));
 const statuses=responses.filter(r=>r.status==='fulfilled').map(r=>r.value.registration.status);assert.equal(statuses.filter(s=>s==='confirmed').length,1);if(waitlist){assert.equal(statuses.filter(s=>s==='waitlisted').length,tokens.length-1);assert.equal(responses.filter(r=>r.status==='rejected').length,0);}else{assert.equal(statuses.length,1);assert.ok(responses.filter(r=>r.status==='rejected').every(r=>r.reason.code==='P0001'&&r.reason.message==='The guest list is full and the waitlist is closed.'));}
}else{
 const registrations=(process.env.LIVE_REGISTRATION_IDS??'').split(',').map(x=>x.trim()).filter(Boolean);
 assert.equal(registrations.length,tokens.length,'Set the matching pending registration IDs.');
 const approvers=(process.env.LIVE_ADMIN_TOKENS??'').split(',').map(x=>x.trim()).filter(Boolean);assert.ok(approvers.length>=2&&approvers.length<=10,'Use at least two independent authorized staging approvers.');const approverIds=approvers.map(token=>JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).sub);assert.equal(new Set(approverIds).size,approvers.length);
 responses=await Promise.allSettled(registrations.map((registrationId,i)=>rpc('irl_action',{p_action:{type:'registration-decision',registrationId,decision:'approve'}},approvers[i%approvers.length])));if(waitlist)assert.ok(responses.every(r=>r.status==='fulfilled'));else{assert.equal(responses.filter(r=>r.status==='fulfilled').length,1);assert.ok(responses.filter(r=>r.status==='rejected').every(r=>r.reason.code==='P0001'&&r.reason.message==='The guest list is full and the waitlist is closed.'));}
 const states=await Promise.all(tokens.map(token=>rpc('irl_bootstrap',{p_city_id:null},token)));const statuses=states.map((s,i)=>s.registrations.find(r=>r.id===registrations[i])?.status);assert.equal(statuses.filter(s=>s==='confirmed').length,1);assert.equal(statuses.filter(s=>s=== (waitlist?'waitlisted':'pending')).length,tokens.length-1);
}
const after=await rpc('irl_bootstrap',{p_city_id:null},tokens[0]);const updated=after.moments.find(m=>m.id===id);assert.equal(updated.registered_count,updated.capacity,'Exactly the final place should be taken.');
console.log(`PASS: ${tokens.length} concurrent live ${mode} requests; confirmed count equals capacity. No tokens printed.`);
console.log('Next, cancel the confirmed staging booking, verify FIFO promotion, rejoin and clean up the staging registrations.');

}
void main().catch(()=>{console.error('Live capacity verification failed. Check the isolated staging setup, eligible test sessions and private .env.live configuration. No provider diagnostics or credentials are printed.');process.exitCode=1;});
