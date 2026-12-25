interface PhotoRequest {
  source:string;
  photoId?:string;
}

/** One bounded download at a time; keep the painted photo until its replacement loads. */
export class PhotoLoader {
  private desired:PhotoRequest|undefined;
  private loaded:PhotoRequest|undefined;
  private pending:HTMLImageElement|undefined;
  private timeout:ReturnType<typeof setTimeout>|undefined;
  private timer:ReturnType<typeof setTimeout>|undefined;
  private disposed=false;
  private attempts=0;
  private paint:(url:string,photoId?:string)=>void;
  constructor(paint:(url:string,photoId?:string)=>void){this.paint=paint;}
  show(source?:string,photoId?:string){
    if(this.disposed)return;
    if(!source){
      this.desired=undefined;
      // A selected photo can be waiting for its URL while the previous one stays visible.
      if(photoId)return;
      this.cancel();this.loaded=undefined;this.paint('');return;
    }
    if(this.desired?.source!==source || this.desired.photoId!==photoId){
      this.attempts=0;
      this.desired={source,photoId};
    }
    // Do not restart a slow download on every slideshow tick.
    this.retry();
  }
  retry=()=>{
    const request=this.desired;
    if(this.disposed || this.pending || !request)return;
    const {source,photoId}=request;
    if(this.loaded?.source===source && this.loaded.photoId===photoId)return;
    this.cancel();
    if(document.hidden){this.timer=setTimeout(this.retry,10000);return;}
    const image=new Image();this.pending=image;
    let candidate=source;
    if(this.attempts++){
      const url=new URL(source,location.href);url.searchParams.set('photo-retry',String(Date.now()));candidate=url.href;
    }
    const failed=()=>{
      if(this.disposed || this.pending!==image)return;
      this.cancel();
      if(this.desired!==request)this.retry();else this.timer=setTimeout(this.retry,10000);
    };
    image.onload=()=>{
      if(this.disposed || this.pending!==image)return;
      clearTimeout(this.timeout);this.pending=undefined;this.loaded=request;this.paint(candidate,photoId);
      if(this.desired!==request){this.attempts=0;this.retry();}
    };
    image.onerror=failed;this.timeout=setTimeout(failed,15000);image.src=candidate;
  };
  private cancel(){
    clearTimeout(this.timer);clearTimeout(this.timeout);
    if(this.pending){this.pending.onload=null;this.pending.onerror=null;this.pending.src='';this.pending=undefined;}
  }
  dispose(){this.disposed=true;this.cancel();}
}
