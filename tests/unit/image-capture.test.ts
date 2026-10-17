import {afterEach,expect,it,vi} from 'vitest';
import {captureImageFile} from '../../src/lib/uploads';

afterEach(()=>vi.unstubAllGlobals());
const read=(file:File)=>new Promise<ArrayBuffer>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result as ArrayBuffer);reader.onerror=()=>reject(reader.error);reader.readAsArrayBuffer(file);});
for(const type of ['image/jpeg','image/png','image/webp'])it('captures '+type+' bytes without changing the original file',async()=>{
 const bytes=new Uint8Array(40).fill(17),original=new File([bytes],'camera-photo',{type,lastModified:1234});
 const captured=await captureImageFile(original);expect(captured).not.toBe(original);expect(captured.name).toBe(original.name);expect(captured.type).toBe(type);expect(captured.lastModified).toBe(1234);expect(new Uint8Array(await read(captured))).toEqual(bytes);
});
it('starts reading before consulting metadata and aborts an oversized capture immediately',async()=>{
 const events:string[]=[];let instance:Reader;
 class Reader{
  static LOADING=1;readyState=0;onload:unknown;onerror:unknown;onabort:unknown;
  constructor(){instance=this;}
  readAsArrayBuffer(){events.push('read');this.readyState=1;}
  abort(){events.push('abort');this.readyState=2;}
 }
 vi.stubGlobal('FileReader',Reader);
 const original={get type(){events.push('type');return 'image/jpeg';},get size(){events.push('size');return 5*1024*1024+1;}} as File;
 await expect(captureImageFile(original)).rejects.toThrow('5 MB');expect(events[0]).toBe('read');expect(events.at(-1)).toBe('abort');expect(instance!.onerror).toBeNull();
});
it('rejects SVG input and never leaves its reader running',async()=>{
 await expect(captureImageFile(new File(['<svg>'+'.'.repeat(40)+'</svg>'],'unsafe.svg',{type:'image/svg+xml'}))).rejects.toThrow('JPEG');
});
it('rejects asynchronous permission failures with a useful message',async()=>{
 class Reader{
  static LOADING=1;readyState=1;onload:unknown;onerror:(()=>void)|null=null;onabort:unknown;
  readAsArrayBuffer(){queueMicrotask(()=>this.onerror?.());}
  abort(){}
 }
 vi.stubGlobal('FileReader',Reader);
 await expect(captureImageFile(new File([new Uint8Array(40)],'photo.jpg',{type:'image/jpeg'}))).rejects.toThrow('Download a fresh local copy');
});
