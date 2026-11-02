import {BaseAuthStore, type RecordModel} from 'pocketbase';

type Persistence=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
function browserStorage():Persistence|undefined {
  try { return typeof window==='undefined'?undefined:window.localStorage; } catch { return undefined; }
}

// Keep a working session in memory even when WebView storage is full or blocked.
// Persistence is a backup, never a prerequisite for accepting refreshed auth.
export class DisplayAuthStore extends BaseAuthStore {
  private key:string;
  private storage:Persistence|undefined;
  private removeStorageListener:(()=>void)|undefined;
  constructor(key='frame-display', storage:Persistence|undefined=browserStorage()) {
    super();this.key=key;this.storage=storage;
    try { this.restore(storage?.getItem(key) || null); } catch { /* Start in memory if persistence is inaccessible. */ }
    if(typeof window!=='undefined'){
      const changed=(event:StorageEvent)=>{
        if(event.storageArea===storage && (event.key===key || event.key===null))this.restore(event.newValue);
      };
      window.addEventListener('storage',changed);
      this.removeStorageListener=()=>window.removeEventListener('storage',changed);
    }
  }
  private restore(raw:string|null) {
    try {
      const data=JSON.parse(raw || '{}');
      if(!data || typeof data.token!=='string'){super.clear();return;}
      const record=data.record || data.model;
      super.save(data.token,record && typeof record==='object' && !Array.isArray(record)?record:null);
    } catch { super.clear(); }
  }
  override save(token:string, record?:RecordModel|null) {
    try { this.storage?.setItem(this.key,JSON.stringify({token,record})); } catch { /* The refreshed session still works. */ }
    super.save(token,record);
  }
  override clear() {
    try { this.storage?.removeItem(this.key); } catch { /* Revocation still clears the active session. */ }
    super.clear();
  }
  dispose() { this.removeStorageListener?.(); }
}
