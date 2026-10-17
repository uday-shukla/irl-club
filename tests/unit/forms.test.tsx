import {describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {MemoryRouter} from 'react-router-dom';
vi.mock('../../src/auth/AuthProvider',()=>({useAuth:()=>({session:null})}));
const login=vi.fn();
vi.mock('../../src/lib/supabase',()=>({requireSupabase:()=>({auth:{signInWithPassword:login}})}));
import {AuthPage,safeNext} from '../../src/auth/AuthPages';
import {validateAnswers} from '../../src/components/overlays';
import type {Question} from '../../src/data';
describe('redirect and private answer validation',()=>{
 it('keeps sign-in return URLs on this origin',()=>{for(const x of ['https://elsewhere.test','//elsewhere.test','/\\elsewhere','/auth/login',null])expect(safeNext(x)).toBe('/discover');expect(safeNext('/moments/coffee-walk?from=saved')).toBe('/moments/coffee-walk?from=saved');});
 it('accepts a required No answer and rejects missing required values',()=>{const q=[{id:'yes',label:'Can you attend?',kind:'yes_no',required:true,options:[],position:0}] as Question[];expect(validateAnswers(q,{yes:false})).toBe('');expect(validateAnswers(q,{})).toContain('Can you attend');});
 it('bounds private text answer length',()=>{const q=[{id:'text',label:'Your introduction',kind:'short_text',required:false,options:[],position:0}] as Question[];expect(validateAnswers(q,{text:'a'.repeat(301)})).toContain('Shorten');});
});
it('renders accessible sign-in fields, prevents invalid submission and displays real service errors',async()=>{
 const user=userEvent.setup();render(<MemoryRouter><AuthPage mode="login"/></MemoryRouter>);
 await user.click(screen.getByRole('button',{name:'Log in'}));expect(await screen.findByText('Enter a valid email address.')).toBeVisible();expect(login).not.toHaveBeenCalled();
 await user.type(screen.getByLabelText('Email'),'member@example.test');await user.type(screen.getByLabelText('Password',{exact:true}),'legacy-password');login.mockResolvedValueOnce({error:new Error('Invalid login credentials')});await user.click(screen.getByRole('button',{name:'Log in'}));expect(await screen.findByRole('alert')).toHaveTextContent('email and password did not work');expect(login).toHaveBeenCalledWith({email:'member@example.test',password:'legacy-password'});
});
