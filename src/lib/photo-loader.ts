/** One bounded download at a time; keep the painted photo until its replacement loads. */
export class PhotoLoader {
  private desired='';
  private loaded='';
  private pending:HTMLImageElement|undefined;
  private timeout:ReturnType<typeof setTimeout>|undefined;
  private timer:ReturnType<typeof setTimeout>|undefined;
  private disposed=false;
  private attempts=0;
  private paint:(url:string)=>void;
  constructor(paint:(url:string)=>void){this.paint=paint;}
  show(source?:string){
    if(this.disposed)return;
    if(!source){this.cancel();this.desired='';this.loaded='';this.paint('');return;}
    if(source!==this.desired)this.attempts=0;
    this.desired=source;
    // Do not restart a slow download on every slideshow tick.
    if(!this.pending && this.loaded!==source)this.retry();
  }
  retry=()=>{
    if(this.disposed || this.pending || !this.desired || this.desired===this.loaded)return;
    this.cancel();
    if(document.hidden){this.timer=setTimeout(this.retry,10000);return;}
    const source=this.desired,image=new Image();this.pending=image;
    let candidate=source;
    if(this.attempts++){
      const url=new URL(source,location.href);url.searchParams.set('photo-retry',String(Date.now()));candidate=url.href;
    }
    const failed=()=>{
      if(this.disposed || this.pending!==image)return;
      this.cancel();
      if(this.desired!==source)this.retry();else this.timer=setTimeout(this.retry,10000);
    };
    image.onload=()=>{
      if(this.disposed || this.pending!==image)return;
      clearTimeout(this.timeout);this.pending=undefined;this.loaded=source;this.paint(candidate);
      if(this.desired!==source){this.attempts=0;this.retry();}
    };
    image.onerror=failed;this.timeout=setTimeout(failed,15000);image.src=candidate;
  };
  private cancel(){
    clearTimeout(this.timer);clearTimeout(this.timeout);
    if(this.pending){this.pending.onload=null;this.pending.onerror=null;this.pending.src='';this.pending=undefined;}
  }
  dispose(){this.disposed=true;this.cancel();}
}
