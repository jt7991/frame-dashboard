routerUse((e)=>{
  const path=e.request.url.path;
  if(path==='/version.json' || path==='/index.html' || /^\/(?:$|display(?:\/|$)|editor(?:\/|$)|preview(?:\/|$))/.test(path)){
    e.response.header().set('Cache-Control','no-store');
  }
  if(/^\/(?:_app\/immutable\/|assets\/frame-)/.test(path)){
    // PocketBase's SPA fallback otherwise returns index.html for missing chunks.
    // Keep normal caching for real fingerprinted files; never cache a false JS hit.
    if(!/^\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(path) || path.split('/').some(part=>part==='..'))throw new NotFoundError();
    let publicDir=__hooks+'/../pb_public';
    const args=$os.args;
    for(let i=0;i<args.length;i++){
      if(args[i].startsWith('--publicDir='))publicDir=args[i].slice('--publicDir='.length);
      else if(args[i]==='--publicDir' && args[i+1])publicDir=args[++i];
    }
    let exists=false;
    try { exists=!$os.stat($filepath.join(publicDir,path.slice(1))).isDir(); } catch { /* Missing app file. */ }
    if(!exists){e.response.header().set('Cache-Control','no-store');throw new NotFoundError('This app file is no longer available. Reload the page.');}
  }
  return e.next();
});
