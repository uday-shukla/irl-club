import {describe,it,expect} from 'vitest';
import {isPublicSupabaseKey,siteOrigin,validProjectUrl} from '../../src/lib/environment';
const jwt=(role:string)=>btoa('{}')+'.'+btoa(JSON.stringify({role}))+'.signature';
describe('public build configuration',()=>{
 it('accepts only publishable and legacy anon keys',()=>{expect(isPublicSupabaseKey('sb_publishable_fixture_only')).toBe(true);expect(isPublicSupabaseKey(jwt('anon'))).toBe(true);for(const key of [jwt('service_role'),'sb_secret_private','sbp_personal','random-api-key',undefined])expect(isPublicSupabaseKey(key)).toBe(false);});
 it('restricts site origins to HTTPS or local development HTTP',()=>{expect(siteOrigin('https://club.example.test/')).toBe('https://club.example.test');expect(siteOrigin('http://localhost:4173')).toBe('http://localhost:4173');for(const url of ['http://club.example.test','https://club.example.test/path','https://user:pass@club.example.test','https://club.example.test?key=private','javascript:alert(1)'])expect(()=>siteOrigin(url)).toThrow();});
 it('rejects malformed project URLs',()=>{expect(validProjectUrl('https://example.supabase.co')).toBe(true);expect(validProjectUrl('https://example.supabase.co/path')).toBe(false);expect(validProjectUrl('not-a-url')).toBe(false);});
});
