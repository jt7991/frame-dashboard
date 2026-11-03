/** A native, abortable request keeps timed-out kiosk reads from accumulating. */
export function readDisplaySnapshot<T>(url:string,token:string,signal:AbortSignal):Promise<T> {
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(new DOMException('Display request cancelled','AbortError'));return;}
    const request=new XMLHttpRequest();
    let settled=false;
    function finish(error?:unknown,value?:T){
      if(settled)return;settled=true;
      signal.removeEventListener('abort',abort);
      request.onload=null;request.onerror=null;request.ontimeout=null;request.onabort=null;
      if(error)reject(error);else resolve(value!);
    }
    function abort(){request.abort();finish(new DOMException('Display request cancelled','AbortError'));}
    try {
      const target=new URL(url,location.href);target.searchParams.set('sync',String(Date.now()));
      request.open('GET',target.href);request.timeout=15000;
      request.setRequestHeader('Authorization',token);request.setRequestHeader('Accept','application/json');
      request.onload=()=>{
        if(request.status<200 || request.status>=300){finish(Object.assign(new Error('Display request failed'),{status:request.status}));return;}
        try {finish(undefined,JSON.parse(request.responseText) as T);}catch(error){finish(error);}
      };
      request.onerror=()=>finish(new Error('Display network request failed'));
      request.ontimeout=()=>finish(new DOMException('Display request timed out','TimeoutError'));
      request.onabort=()=>finish(new DOMException('Display request cancelled','AbortError'));
      signal.addEventListener('abort',abort,{once:true});request.send();
    } catch(error){finish(error);}
  });
}
