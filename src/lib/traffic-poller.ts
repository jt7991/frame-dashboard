export const TRAFFIC_REFRESH_MS = 600000;
export interface TrafficClock {
  now:()=>number;
  setTimeout:(callback:()=>void,delay:number)=>unknown;
  clearTimeout:(timer:unknown)=>void;
}
const clock:TrafficClock={now:()=>Date.now(),setTimeout:(callback,delay)=>setTimeout(callback,delay),clearTimeout:timer=>clearTimeout(timer as ReturnType<typeof setTimeout>)};
// Keep cadence across visibility/view changes. No background requests or catch-up
// bursts, and a cancelled/late response cannot update a newer request.
export function trafficPoller<T>(options:{
  load:(signal:AbortSignal)=>Promise<T>;
  onStart:()=>void;onData:(data:T)=>void;onError:(error:unknown)=>void;
  onPause:()=>void;onExpire:()=>void;
}, time:TrafficClock=clock) {
  let active=false,disposed=false,lastAttempt:number|null=null;
  let timer:unknown,deadline:unknown,request:AbortController|null=null;
  function cancel() {
    time.clearTimeout(timer);time.clearTimeout(deadline);
    const previous=request;request=null;
    if(previous)lastAttempt=time.now();
    previous?.abort();
  }
  function arm() {
    time.clearTimeout(timer);
    if(!active||disposed)return;
    const remaining=lastAttempt===null?0:Math.max(0,lastAttempt+TRAFFIC_REFRESH_MS-time.now());
    if(remaining){timer=time.setTimeout(check,remaining);return;}
    check();
  }
  function check() {
    if(!active||disposed||request)return;
    lastAttempt=time.now();options.onExpire();options.onStart();
    const current=new AbortController();request=current;
    function done() {
      if(request!==current)return false;
      time.clearTimeout(deadline);request=null;lastAttempt=time.now();return !disposed&&active;
    }
    deadline=time.setTimeout(()=>{
      if(request!==current)return;
      request=null;lastAttempt=time.now();current.abort();
      if(active&&!disposed){options.onError(new Error('Traffic check timed out.'));arm();}
    },15000);
    Promise.resolve().then(()=>{
      if(current.signal.aborted)return undefined;
      return options.load(current.signal);
    }).then(data=>{
      if(done()){if(data!==undefined)options.onData(data);arm();}
    },error=>{if(done()){options.onError(error);arm();}});
  }
  return {
    setActive(next:boolean) {
      if(disposed||active===next)return;
      active=next;
      if(!active){cancel();options.onPause();return;}
      if(lastAttempt!==null&&time.now()-lastAttempt>=TRAFFIC_REFRESH_MS)options.onExpire();
      arm();
    },
    dispose(){disposed=true;active=false;cancel();},
  };
}
