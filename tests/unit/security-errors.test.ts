import {it,expect} from 'vitest';
import {authError} from '../../src/lib/auth-errors';
import {safeError} from '../../src/lib/supabase';
import {adaptState} from '../../src/lib/api';
it('maps known auth codes without reflecting a provider response or sensitive diagnostics',()=>{expect(authError({code:'invalid_credentials',message:'PRIVATE_TOKEN with SQL stack'})).toContain('email and password');expect(authError({code:'otp_expired',message:'PRIVATE_TOKEN'})).toContain('expired');expect(authError(new Error('postgres password=PRIVATE_TOKEN at private schema'))).not.toContain('PRIVATE_TOKEN');expect(authError(null)).toContain('could not finish');});
it('does not display raw database constraint, schema or privilege diagnostics',()=>{for(const code of ['23505','42501','23514','22P02','XX000']){expect(safeError({code,message:'PRIVATE_DATABASE_DIAGNOSTIC'})).not.toContain('PRIVATE_DATABASE_DIAGNOSTIC');}});
it('handles null, primitive and malformed transport errors without a second crash',()=>{for(const value of [null,undefined,'PRIVATE_TOKEN',17,{code:4,message:{private:'TOKEN'}}])expect(safeError(value)).toContain('could not be completed');});
it('invalid bootstrap payloads produce a friendly bounded failure instead of schema errors',()=>{expect(()=>adaptState({secret:'DO_NOT_REFLECT'})).toThrow('club information could not load');});

it('only intentional SQL business messages may cross the database error boundary',()=>{expect(safeError({code:'P0001',message:'The guest list is full and the waitlist is closed.'})).toContain('guest list is full');expect(safeError({code:'P0001',message:'PRIVATE_DATABASE_DIAGNOSTIC'})).not.toContain('PRIVATE_DATABASE_DIAGNOSTIC');expect(safeError({code:'P0001',message:'Answer the required question: What interests you?'})).toContain('required question');});
