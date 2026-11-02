// Some WebViews/proxies don't settle fetch promptly after abort. Release the UI
// deadline independently, and still consume any late result or rejection.
export function abortable<T>(operation:()=>Promise<T>, signal:AbortSignal):Promise<T> {
  return new Promise((resolve,reject)=>{
    const aborted=()=>reject(new DOMException('Request cancelled or timed out','AbortError'));
    if(signal.aborted){aborted();return;}
    signal.addEventListener('abort',aborted,{once:true});
    const cleanup=()=>signal.removeEventListener('abort',aborted);
    try {
      operation().then(value=>{cleanup();if(!signal.aborted)resolve(value);},error=>{cleanup();reject(error);});
    } catch(error){cleanup();reject(error);}
  });
}
