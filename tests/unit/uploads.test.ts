import {File as NodeFile,Buffer} from 'node:buffer';
import {it,expect,vi,afterEach} from 'vitest';
import {prepareImage} from '../../src/lib/uploads';
afterEach(()=>vi.unstubAllGlobals());
const file=(bytes:Uint8Array,type:string)=>new NodeFile([Buffer.from(bytes)],'image',{type}) as unknown as File;
it('rejects unsafe types and excessive input before decoding',async()=>{await expect(prepareImage(file(new Uint8Array(40),'image/svg+xml'))).rejects.toThrow('JPEG');await expect(prepareImage(file(new Uint8Array(5*1024*1024+1),'image/jpeg'))).rejects.toThrow('5 MB');});
it('checks that declared MIME matches actual image signature',async()=>{const bytes=new Uint8Array(40);bytes.set([137,80,78,71]);await expect(prepareImage(file(bytes,'image/jpeg'))).rejects.toThrow('supported image');});
it('rejects unsafe dimensions and closes the decoded bitmap',async()=>{const bytes=new Uint8Array(40);bytes.set([137,80,78,71]);const close=vi.fn();vi.stubGlobal('createImageBitmap',vi.fn().mockResolvedValue({width:8000,height:8000,close}));await expect(prepareImage(file(bytes,'image/png'))).rejects.toThrow('40 megapixels');expect(close).toHaveBeenCalledOnce();});
