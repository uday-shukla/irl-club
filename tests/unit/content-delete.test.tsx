import {describe,it,expect,vi} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {ContentDeleteDialog} from '../../src/components/content-delete-dialog';

describe('content deletion confirmation',()=>{
 it('requires the matching name and a usable reason before one confirmed request',async()=>{
  const user=userEvent.setup(),confirm=vi.fn().mockResolvedValue({ok:true}),close=vi.fn();render(<ContentDeleteDialog open kind="Circle" name="Sunday Walks" onClose={close} onConfirm={confirm}/>);
  const button=screen.getByRole('button',{name:'Delete Circle'});expect(button).toBeDisabled();await user.type(screen.getByLabelText('Type the circle name to confirm'),'Another Circle');await user.type(screen.getByLabelText('Reason for deletion'),'This unused Circle was created in error.');expect(button).toBeDisabled();await user.clear(screen.getByLabelText('Type the circle name to confirm'));await user.type(screen.getByLabelText('Type the circle name to confirm'),'Sunday Walks');expect(button).toBeEnabled();await user.click(button);await waitFor(()=>expect(close).toHaveBeenCalledTimes(1));expect(confirm).toHaveBeenCalledExactlyOnceWith('This unused Circle was created in error.');
 });
 it('retains an exact backend permission error and leaves the dialog open',async()=>{
  const user=userEvent.setup(),confirm=vi.fn().mockRejectedValue(new Error('You do not have permission for this action.')),close=vi.fn();render(<ContentDeleteDialog open kind="Moment" name="Coffee Walk" onClose={close} onConfirm={confirm}/>);
  await user.type(screen.getByLabelText('Type the moment name to confirm'),'Coffee Walk');await user.type(screen.getByLabelText('Reason for deletion'),'This fixture is no longer needed.');await user.click(screen.getByRole('button',{name:'Delete Moment'}));expect(await screen.findByRole('alert')).toHaveTextContent('You do not have permission');expect(close).not.toHaveBeenCalled();expect(screen.getByRole('button',{name:'Delete Moment'})).toBeEnabled();
 });
 it('prevents double submissions while the backend request remains pending',async()=>{
  const user=userEvent.setup();let resolve!:(value:unknown)=>void;const confirm=vi.fn(()=>new Promise(r=>resolve=r)),close=vi.fn();render(<ContentDeleteDialog open kind="Circle" name="Unused Circle" onClose={close} onConfirm={confirm}/>);
  await user.type(screen.getByLabelText('Type the circle name to confirm'),'Unused Circle');await user.type(screen.getByLabelText('Reason for deletion'),'This fixture is no longer needed.');await user.dblClick(screen.getByRole('button',{name:'Delete Circle'}));expect(confirm).toHaveBeenCalledTimes(1);expect(screen.getByRole('button',{name:'Deleting…'})).toBeDisabled();resolve({ok:true});await waitFor(()=>expect(close).toHaveBeenCalledTimes(1));
 });
});
