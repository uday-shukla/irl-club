import {beforeEach,it,expect,vi,afterEach} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const fixture=vi.hoisted(()=>({execute:vi.fn(),remove:vi.fn(),upload:vi.fn()}));
vi.mock('../../src/state',()=>({useClub:()=>({execute:fixture.execute,can:()=>true})}));
vi.mock('../../src/lib/uploads',async importOriginal=>({...await importOriginal<typeof import('../../src/lib/uploads')>(),uploadImage:fixture.upload}));
vi.mock('../../src/lib/supabase',()=>({requireSupabase:()=>({storage:{from:()=>({remove:fixture.remove})}})}));
import {ImageUpload} from '../../src/components/media';
beforeEach(()=>{fixture.execute.mockReset();fixture.remove.mockReset();fixture.upload.mockReset();URL.createObjectURL=vi.fn(()=>'/isolated-preview.webp');URL.revokeObjectURL=vi.fn();});
afterEach(()=>vi.unstubAllGlobals());
const photo=()=>new File([new Uint8Array([137,80,78,71,...Array(36).fill(0)])],'photo.png',{type:'image/png'});
const readFile=(file:File)=>new Promise<ArrayBuffer>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(file);});
it('shows the original failure and an orphan warning when failed-upload cleanup also rejects',async()=>{
 fixture.upload.mockResolvedValue({bucket:'moment-media',path:'fixture/isolated.webp',mime_type:'image/webp',size_bytes:1000});fixture.execute.mockRejectedValue(new Error('Registration of this image failed'));fixture.remove.mockRejectedValue(new Error('Network interrupted'));
 render(<ImageUpload onUploaded={vi.fn()}/>);const user=userEvent.setup();await user.upload(screen.getByLabelText('Upload Moment photo'),photo());await user.type(await screen.findByLabelText('Describe the image for screen readers'),'A described city photograph');await user.click(screen.getByRole('button',{name:'Upload photo'}));
 expect(await screen.findByRole('alert')).toHaveTextContent('Registration of this image failed');expect(screen.getByRole('alert')).toHaveTextContent('unused upload may remain');expect(screen.getByRole('button',{name:'Upload photo'})).toBeEnabled();expect(screen.queryByRole('status')).toBeNull();
});
it('captures during selection and uploads the copy after the original device file becomes unreadable',async()=>{
 const original=photo(),nativeRead=FileReader.prototype.readAsArrayBuffer;let expired=false;const calls:File[]=[];
 vi.spyOn(FileReader.prototype,'readAsArrayBuffer').mockImplementation(function(this:FileReader,file:Blob){
  calls.push(file as File);if(file===original&&expired)throw new DOMException('The requested file could not be read','NotReadableError');nativeRead.call(this,file);
 });
 const expected=new Uint8Array(await readFile(photo()));calls.length=0;
 fixture.upload.mockImplementation(async(file:File)=>{expect(file).not.toBe(original);expect(new Uint8Array(await readFile(file))).toEqual(expected);return {bucket:'avatars',path:'fixture/captured.webp',mime_type:'image/webp',size_bytes:1000};});
 fixture.execute.mockResolvedValue({entityId:'captured-image'});const onUploaded=vi.fn(),onBusyChange=vi.fn();
 render(<ImageUpload bucket="avatars" onUploaded={onUploaded} onBusyChange={onBusyChange}/>);const user=userEvent.setup();const input=screen.getByLabelText('Upload profile photo') as HTMLInputElement;
 await user.upload(input,original);expired=true;expect(calls[0]).toBe(original);
 await waitFor(()=>expect(screen.getByRole('button',{name:'Upload photo'})).toBeEnabled());expect(input.value).toBe('');expect(fixture.upload).not.toHaveBeenCalled();
 await user.click(screen.getByRole('button',{name:'Upload photo'}));await waitFor(()=>expect(onUploaded).toHaveBeenCalledWith('captured-image','fixture/captured.webp'));
 expect(fixture.execute).toHaveBeenCalledWith({type:'register-media',media:{bucket:'avatars',path:'fixture/captured.webp',mime_type:'image/webp',size_bytes:1000,alt:'Profile photo'}});
 expect(screen.getByRole('status')).toHaveTextContent('Photo uploaded.');expect(onBusyChange.mock.calls.map(([busy])=>busy)).toEqual([true,false,true,false]);
});
it('shows a recoverable file-read error and permits selecting the same photo again',async()=>{
 const original=photo();vi.spyOn(FileReader.prototype,'readAsArrayBuffer').mockImplementationOnce(()=>{throw new DOMException('Permission changed','NotReadableError');});
 fixture.upload.mockResolvedValue({bucket:'avatars',path:'fixture/retry.webp',mime_type:'image/webp',size_bytes:1000});fixture.execute.mockResolvedValue({entityId:'retry-image'});
 render(<ImageUpload bucket="avatars" onUploaded={vi.fn()}/>);const user=userEvent.setup();const input=screen.getByLabelText('Upload profile photo') as HTMLInputElement;
 await user.upload(input,original);expect(await screen.findByRole('alert')).toHaveTextContent('This photo could not be read from your device');expect(input).toBeEnabled();expect(input.value).toBe('');expect(fixture.upload).not.toHaveBeenCalled();
 await user.upload(input,original);await waitFor(()=>expect(screen.getByRole('button',{name:'Upload photo'})).toBeEnabled());await user.click(screen.getByRole('button',{name:'Upload photo'}));expect(await screen.findByRole('status')).toHaveTextContent('Photo uploaded.');expect(screen.queryByRole('alert')).toBeNull();
});
