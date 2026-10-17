// Bound read/sign/auth requests so an interrupted connection can reach a retry state.
// Large binary uploads have their own XMLHttpRequest progress and timeout.
export async function boundedFetch(input:RequestInfo|URL,init?:RequestInit){
 const controller=new AbortController();const source=init?.signal??(typeof Request!=='undefined'&&input instanceof Request?input.signal:undefined);
 const abort=()=>controller.abort(source?.reason);if(source?.aborted)abort();else source?.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(()=>controller.abort(new DOMException('Request timed out','TimeoutError')),20_000);
 try{return await fetch(input,{...init,signal:controller.signal});}finally{clearTimeout(timer);source?.removeEventListener('abort',abort);}
}
