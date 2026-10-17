import {beforeEach,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const fixture=vi.hoisted(()=>({execute:vi.fn(),remove:vi.fn(),upload:vi.fn()}));
vi.mock('../../src/state',()=>({useClub:()=>({execute:fixture.execute,can:()=>true})}));
vi.mock('../../src/lib/uploads',()=>({uploadImage:fixture.upload}));
vi.mock('../../src/lib/supabase',()=>({requireSupabase:()=>({storage:{from:()=>({remove:fixture.remove})}})}));
import {ImageUpload} from '../../src/components/media';
beforeEach(()=>{fixture.execute.mockReset();fixture.remove.mockReset();fixture.upload.mockReset();URL.createObjectURL=vi.fn(()=>'/isolated-preview.webp');URL.revokeObjectURL=vi.fn();});
it('shows the original failure and an orphan warning when failed-upload cleanup also rejects',async()=>{
 fixture.upload.mockResolvedValue({bucket:'moment-media',path:'fixture/isolated.webp',mime_type:'image/webp',size_bytes:1000});fixture.execute.mockRejectedValue(new Error('Registration of this image failed'));fixture.remove.mockRejectedValue(new Error('Network interrupted'));
 render(<ImageUpload onUploaded={vi.fn()}/>);const user=userEvent.setup();await user.upload(screen.getByLabelText('Upload Moment photo'),new File(['isolated'], 'image.webp',{type:'image/webp'}));await user.type(screen.getByLabelText('Describe the image for screen readers'),'A described city photograph');await user.click(screen.getByRole('button',{name:'Upload photo'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('Registration of this image failed');expect(screen.getByRole('alert')).toHaveTextContent('unused upload may remain');expect(screen.getByRole('button',{name:'Upload photo'})).toBeEnabled();expect(screen.queryByRole('status')).toBeNull();
});
