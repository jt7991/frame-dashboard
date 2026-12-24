export type EditorTab = 'layout'|'schedule'|'photos'|'share'|'displays'|'integrations';
export interface EditorLocation {
  surface:string;
  tab:EditorTab;
  widget:string;
  inspector:'widget'|'theme';
  view:string;
  album:string;
}

type LocationURL = Pick<URL,'href'|'pathname'> & {searchParams:Pick<URLSearchParams,'get'>};

export function readEditorLocation(url:LocationURL):EditorLocation {
  const params=url.searchParams;
  const recordId=(value:string|null)=>value&&/^[a-zA-Z0-9]{15}$/.test(value)?value:'';
  const tab=url.pathname.split('/')[2]||params.get('tab'),widget=params.get('widget');
  return {
    surface:params.get('surface')==='new'?'new':recordId(params.get('surface')),
    tab:tab==='schedule'||tab==='photos'||tab==='share'||tab==='displays'||tab==='integrations'?tab:'layout',
    widget:widget&&/^[a-zA-Z0-9_-]{1,100}$/.test(widget)?widget:'',
    inspector:params.get('inspector')==='theme'?'theme':'widget',
    view:/^(everyday|forecast|calendar|dashboard|[a-f0-9-]{36})$/i.test(params.get('view')||'') ? params.get('view')! : '',
    album:recordId(params.get('album')),
  };
}

export function editorLocationURL(base:LocationURL,state:EditorLocation):URL {
  const url=new URL(`/editor/${state.tab}`,base.href);
  const release=base.searchParams.get('release');
  if(release&&/^[a-zA-Z0-9-]{1,100}$/.test(release))url.searchParams.set('release',release);
  if(state.surface)url.searchParams.set('surface',state.surface);
  if(state.widget)url.searchParams.set('widget',state.widget);
  if(state.inspector==='theme')url.searchParams.set('inspector','theme');
  if(state.view)url.searchParams.set('view',state.view);
  if(state.album)url.searchParams.set('album',state.album);
  return url;
}
