import {reloadForRelease, watchDeployments} from './deployment-updates.ts';

export function pairedDisplayCanReload(href:string, hasSurface:boolean, hasError:boolean, storage?:Pick<Storage,'getItem'>):boolean {
  const url=new URL(href);
  const fragment=new URLSearchParams(url.hash.slice(1));
  if(['email','password'].some(key=>url.searchParams.has(key)||fragment.has(key)))return false;
  if(hasSurface)return true;
  if(!hasError)return false;
  try { const saved=JSON.parse((storage || window.localStorage).getItem('frame-display')||'null');return Boolean(saved?.token && saved.record?.collectionName==='devices'); }
  catch { return false; }
}

export function recoverDisplayPage(build:string, completed:(reloaded:boolean)=>void) {
  // Reuse full deployment validation, including same-build recovery after a
  // failed import. The existing session guard allows one attempt per build pair.
  let stop=()=>{};
  stop=watchDeployments('page-error-'+build,release=>{
    stop();completed(reloadForRelease(build,release.id));
  });
  return ()=>stop();
}

export function describePageError(error:unknown):{message:string;reference:string} {
  const raw=error instanceof Error?error.message:String(error);
  const message=raw.replace(/https?:\/\/[^\s'"<>]+/g,value=>{
    try { const url=new URL(value);return url.origin+url.pathname; } catch { return '[URL]'; }
  }).replace(/\b(?:email|password|token)\s*[=:]\s*[^\s,;&]+/gi,'[private value]')
    .replace(/\b[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\b/g,'[private token]')
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g,'[private email]').replace(/\s+/g,' ').slice(0,180);
  const name=error instanceof Error?error.name:'Error';
  const kind=/dynamically imported|module script|importing a module|Loading chunk|Failed to fetch/i.test(raw)?'APP-FILE':/effect_update_depth_exceeded/.test(raw)?'RENDER-LOOP':name==='TypeError'?'TYPE':name==='RangeError'?'RANGE':'PAGE';
  const frame=error instanceof Error?error.stack?.match(/\/_app\/immutable\/[\w/.-]+:\d+:\d+/)?.[0]?.split('/').pop():undefined;
  return {message:message || 'The page could not finish loading.',reference:kind+(frame?' '+frame:'')};
}
