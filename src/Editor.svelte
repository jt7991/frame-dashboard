<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { beforeNavigate, goto, invalidate } from '$app/navigation';
  import { page, navigating } from '$app/state';
  import type { PageData } from './routes/editor/[[tab]]/$types';
  import Login from './lib/Login.svelte';
  import Household from './lib/Household.svelte';
  import Canvas from './lib/Canvas.svelte';
  import Horizon from './lib/Horizon.svelte';
  import PresetSettingsPanel from './lib/PresetSettings.svelte';
  import SharedSettings from './lib/SharedSettings.svelte';
  import ScheduleSettings from './lib/ScheduleSettings.svelte';
  import {upgradeSchedule,scheduleProblems,screenChoicesFor} from './lib/schedule';
  import Photos from './lib/Photos.svelte';
  import Icon from './lib/Icon.svelte';
  import WeatherSettings from './lib/WeatherSettings.svelte';
  import CommuteSettings from './lib/CommuteSettings.svelte';
  import CalendarSettings from './lib/CalendarSettings.svelte';
  import CalendarConnection from './lib/CalendarConnection.svelte';
  import ClockSettings from './lib/ClockSettings.svelte';
  import SeasonalSettings from './lib/SeasonalSettings.svelte';
  import DoorSettings from './lib/DoorSettings.svelte';
  import DoorAlert from './lib/DoorAlert.svelte';
  import { editorLocationURL, readEditorLocation, type EditorLocation } from './lib/editor-navigation';
  import { editorPB as pb, photoUrls, errorMessage, type RecordModel } from './lib/pb';
  import EinkStage from './lib/EinkStage.svelte';
  import { sharedPreferences, surfaceClock, surfaceCommute, type PresetView, initialLayout, asEink, asNormal, panelOf, einkSizes, newWidget, freePosition, overlaps, layoutTextIsEink, boardsOf, materializeBoards, addBoard, duplicateBoard, removeBoard, migratePhotoBoards, layoutForFace, addPhotoPreset, type Layout, type Widget, type WidgetType } from './lib/layout';
  let { workspace }: { workspace: PageData['workspace'] } = $props();
  let user = $state(pb.authStore.record);
  let surfaces = $state<RecordModel[]>([]); let surfaceId = $state(''); let title = $state('');
  const route = $derived(readEditorLocation(page.url));
  function prepareLayout(next:Layout):Layout {
    next.preferences ??= sharedPreferences(next);
    next.preferences.clock ??= {...surfaceClock(next)};
    if(next.theme.kind!=='eink')next.preferences.commute ??= {...surfaceCommute(next)};
    upgradeSchedule(next);
    migratePhotoBoards(next);
    return next;
  }
  let layout = $state<Layout>(prepareLayout(initialLayout()));
  let activeBoardId = $state('dashboard');
  let dragType = $state<WidgetType | ''>('');
  let ignoreShelfClick = false;
  const boardList = $derived(boardsOf(layout));
  const activeBoard = $derived(boardList.find(board=>board.id===activeBoardId) || boardList[0]);
  function editingWidgets(): Widget[] { return layout.theme.kind==='eink' ? layout.widgets : (activeBoard?.widgets || layout.widgets); }
  const selectedId = $derived(route.widget);
  let photos = $state<RecordModel[]>([]); let urls = $state<Record<string,string>>({});
  let devices = $state<RecordModel[]>([]); let displaySecret = $state(''); let displayForcesSnapshot = $state(false);
  const tab = $derived(route.tab);
  const inspector = $derived(route.inspector);
  let busy = $state(false); let loading = $state(true); let message = $state(''); let error = $state('');
  const opening = $derived(loading || Boolean(navigating.to && navigating.to.url.searchParams.get('surface') !== page.url.searchParams.get('surface')));
  let saved = $state(''); let published = $state(''); let appliedLoadId = '';
  const selected = $derived(editingWidgets().find(w=>w.id===selectedId));
  const unscheduled = $derived(activeBoard && layout.schedule &&
    !layout.schedule.rotation.includes(activeBoard.id) &&
    !(layout.schedule.enabled && layout.schedule.windows.some(rule=>rule.screens.includes(activeBoard.id))));
  const editingView = $derived(activeBoard?.face || 'everyday');
  const fingerprint = $derived(JSON.stringify({title,layout}));
  const dirty = $derived(Boolean(user)&&!loading&&fingerprint!==saved);
  const hasUnpublished = $derived(JSON.stringify(layout)!==published);
  const eink = $derived(layout.theme.kind === 'eink');
  const boundEink = $derived(eink || layoutTextIsEink(published));
  const displaySnapshot = $derived(Boolean(displaySecret) && (displayForcesSnapshot || boundEink));
  const displayLink = $derived(displaySecret ? `${location.origin}/display${displaySnapshot ? `?mode=eink&${displaySecret}` : `#${displaySecret}`}` : '');
  const panel = $derived(panelOf(layout));
  let einkWidth = $state(0);
  const einkScale = $derived(einkWidth > 0 ? Math.min(1, einkWidth / panel.width) : 1);
  const catalog = $derived<{type:WidgetType;title:string;description:string}[]>(eink ? [
    {type:'clock',title:'Clock & date',description:'Time, weekday, and the date.'},
    {type:'note',title:'Note',description:'A reminder on the panel.'},
    {type:'countdown',title:'Countdown',description:'Days until a date.'},
    {type:'weather',title:'Weather',description:'Conditions and two forecast days.'},
    {type:'calendar',title:'Google Calendar',description:'Read-only agenda, day and week.'},
    {type:'events',title:'Events',description:'A few dates you type in.'},
  ] : [
    {type:'clock',title:'Clock & date',description:'Your time, your timezone.'},
    {type:'photos',title:'Photo slideshow',description:'A rotating view of your favorites.'},
    {type:'note',title:'Note',description:'A reminder, a quote, a little hello.'},
    {type:'countdown',title:'Countdown',description:'Something worth looking forward to.'},
    {type:'weather',title:'Weather',description:'Your location. A three-day outlook.'},
    {type:'commute',title:'Drive time',description:'Your regular route, with current traffic.'},
    {type:'calendar',title:'Google Calendar',description:'Read-only agenda, day and week.'},
  ]);
  async function loadPhotos(){photos=await pb.collection('photos').getFullList();urls=await photoUrls(pb,photos);}
  function normalizeRoute(state:EditorLocation):EditorLocation {
    return {...state,surface:surfaceId||'new',widget:editingWidgets().some(widget=>widget.id===state.widget)?state.widget:''};
  }
  function resetSurface(){
    surfaceId='';title=`Surface ${surfaces.length+1}`;layout=prepareLayout(initialLayout());activeBoardId='dashboard';saved='';published='';devices=[];displaySecret='';displayForcesSnapshot=false;
  }
  function syncBoards(){
    if(!layout.boards?.length)return;
    layout.widgets=layout.boards[0].widgets;
    for(const board of layout.boards){
      if(!board.face||!board.preset)continue;
      if(board.id===board.face){
        layout.presets??={};
        layout.presets[board.face]=board.preset;
      }
      const calendar=board.widgets.find(widget=>widget.type==='calendar');
      if(calendar&&board.preset.calendar)calendar.settings=board.preset.calendar;
    }
  }
  function setKind(event:Event){
    const select=event.currentTarget as HTMLSelectElement;
    const next=select.value==='eink'?'eink':'normal';
    if(next==='eink'&&layout.theme.kind!=='eink'){
      syncBoards();
      const grids=layout.boards?.length?layout.boards.flatMap(board=>board.widgets):layout.widgets;
      const extraBoards=(layout.boards?.length||0)>1;
      const drops=grids.some(widget=>widget.type==='photos')||layout.theme.presentation==='horizon'||Boolean(layout.presets)||Boolean(layout.schedule)||extraBoards;
      if(drops&&!confirm(extraBoards?'Make this an e-ink surface? Photo widgets, photo presets, custom layouts and screen schedules are removed.':'Make this an e-ink surface? Photo widgets, photo presets and screen schedules are removed.')){select.value='normal';return;}
      layout=asEink(layout);activeBoardId='dashboard';
    }else if(next==='normal'&&layout.theme.kind==='eink'){
      if(layout.widgets.some(widget=>widget.type==='events')&&!confirm('Make this a color display? The events widget is removed.')){select.value='eink';return;}
      layout=prepareLayout(asNormal(layout));activeBoardId='dashboard';
    }
  }
  function setPanel(event:Event){
    const [width,height]= (event.currentTarget as HTMLSelectElement).value.split('x').map(Number);
    layout.theme.panel={width,height};
  }
  async function navigate(patch:Partial<EditorLocation>,replace=false){
    const next=editorLocationURL(page.url,{...route,...patch});
    if(next.href===page.url.href)return true;
    try{await goto(next,{replace,reset:false});}catch{return false;}
    return page.url.href===next.href;
  }
  async function openSurface(id:string){
    return navigate({surface:id,widget:'',inspector:'widget',view:''});
  }
  $effect(()=>{
    const next=workspace;
    if(!next){loading=pb.authStore.isValid;return;}
    untrack(()=>{
      if(next.loadId===appliedLoadId)return;
      appliedLoadId=next.loadId;
      surfaces=next.surfaces;photos=next.photos;urls=next.urls;
      const retainDraft=Boolean(next.record&&surfaceId===next.record.id&&user?.id===next.owner);
      displaySecret='';displayForcesSnapshot=false;message='';error=next.notice||(retainDraft?error:'');
      if(next.record){
        if(!retainDraft){
          surfaceId=next.record.id;title=next.record.title;layout=prepareLayout(structuredClone(next.record.draft));
          activeBoardId=boardsOf(layout).find(board=>page.url.searchParams.has('view')&&board.id===readEditorLocation(page.url).view)?.id||boardsOf(layout)[0]?.id||'dashboard';
          saved=JSON.stringify({title,layout});
        }
        published=next.published;devices=next.devices;
      }else{resetSurface();if(!surfaces.length)title='My first surface';}
      loading=false;
      const canonical=editorLocationURL(page.url,normalizeRoute(readEditorLocation(page.url)));
      if(canonical.href!==page.url.href)void goto(canonical,{replace:true,reset:false});
    });
  });
  beforeNavigate(navigation=>{
    if(!user||navigation.willUnload)return;
    const target=navigation.to?.url;
    const inEditor=target&&/^\/editor(?:\/(?:schedule|layout|photos|displays|integrations))?\/?$/.test(target.pathname);
    const nextSurface=inEditor?(readEditorLocation(target).surface||surfaces[0]?.id||'new'):'';
    if(inEditor&&nextSurface===(surfaceId||'new'))return;
    if(busy||(dirty&&!confirm('Discard unsaved changes to this surface?')))navigation.cancel();
  });
  onMount(()=>{
    let identity=pb.authStore.record?.id||'';
    const remove=pb.authStore.onChange(()=>{
      user=pb.authStore.record;
      const nextIdentity=user?.id||'';
      if(nextIdentity!==identity){
        identity=nextIdentity;
        loading=Boolean(user);
        if(!user){surfaces=[];surfaceId='';saved='';appliedLoadId='';}
        void invalidate('frame:editor');
      }
    });
    if(!pb.authStore.isValid)pb.authStore.clear();
    const refresh=setInterval(()=>{if(user)void loadPhotos().catch(()=>{});},60000);
    return()=>{remove();clearInterval(refresh);};
  });
  async function save(){
    if(!title.trim())throw new Error('Give this surface a name first.');
    syncBoards();
    if(layout.boards?.some(board=>!board.name.trim()))throw new Error('Give each layout a name.');
    if(layout.schedule){const allowed=layout.theme.kind==='eink'?undefined:screenChoicesFor(layout).map(choice=>choice.id);const problems=scheduleProblems(layout.schedule,allowed);if(problems.length)throw new Error(problems.join(' '));}
    const household=await pb.send('/api/frame/household',{});
    const data={title:title.trim(),draft:JSON.parse(JSON.stringify(layout)),owner:household.owner};
    const record=surfaceId?await pb.collection('dashboards').update(surfaceId,data):await pb.collection('dashboards').create(data);
    surfaceId=record.id;
    if(title.trim()===data.title)title=record.title;
    saved=JSON.stringify({title:record.title,layout:data.draft});
    await goto(editorLocationURL(page.url,normalizeRoute(route)),{replace:true,reset:false});
    surfaces=await pb.collection('dashboards').getFullList();
    return record;
  }
  async function saveDraft(){busy=true;error='';message='';try{await save();message='Draft saved. Your displays are unchanged.';}catch(e){error=errorMessage(e);}finally{busy=false;}}
  async function publish(){
    busy=true;error='';message='';
    try{const record=await save();const result=await pb.send(`/api/frame/publish/${surfaceId}`,{method:'POST'});published=JSON.stringify(record.draft);message=`Published revision ${result.revision}. Connected displays will update.`;}
    catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  async function selectWidget(id:string){
    await navigate({widget:id,inspector:'widget'});
    await tick();
    document.querySelector('.inspector')?.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  function add(type:WidgetType, at?:{x:number;y:number}){
    const widgets=editingWidgets();
    const width=4,height=type==='weather'||type==='calendar'?4:2;
    if(at){
      const x=Math.max(0,Math.min(at.x,12-width)),y=Math.max(0,Math.min(at.y,8-height));
      if(overlaps({id:'new',x,y,w:width,h:height},widgets)){message='That space is occupied. The widget was not added.';return;}
      const widget=newWidget(type,x,y);widgets.push(widget);if(activeBoard?.face)editOnGrid();void selectWidget(widget.id);return;
    }
    const position=freePosition(widgets,width,height);
    const existing=widgets.find(widget=>widget.type===type);
    if(existing && (activeBoard?.face || !position)){
      message=`Opened your existing ${type} settings. No duplicate added.`;
      void selectWidget(existing.id);return;
    }
    if(!position){
      message=`No 4 × ${height} space available. Resize or remove a widget on this layout first.`;
      window.scrollTo({top:0,behavior:'instant'});return;
    }
    const widget=newWidget(type,position.x,position.y);widgets.push(widget);if(activeBoard?.face)editOnGrid();
    void selectWidget(widget.id);
  }
  function removeSelected(){
    const next=editingWidgets().filter(w=>w.id!==selectedId);
    if(layout.theme.kind==='eink'||!layout.boards?.length)layout.widgets=next;
    else{const board=layout.boards.find(item=>item.id===activeBoardId)||layout.boards[0];board.widgets=next;layout.widgets=layout.boards[0].widgets;}
    void navigate({widget:''},true);
  }
  function resize(key:'x'|'y'|'w'|'h',event:Event){
    if(!selected)return;const input=event.currentTarget as HTMLInputElement;const value=Number(input.value)-(key==='x'||key==='y'?1:0);
    const next={...selected,[key]:value};
    if(!Number.isInteger(value)||next.x<0||next.y<0||next.w<1||next.h<1||next.x+next.w>12||next.y+next.h>8||overlaps(next,editingWidgets())){message='That position overlaps another widget or extends beyond the surface.';input.value=String(selected[key]+(key==='x'||key==='y'?1:0));return;}
    selected[key]=value;
  }
  function selectBoard(id:string){activeBoardId=id;void navigate({widget:'',view:id,inspector:'widget'});}
  $effect(()=>{
    const board=boardList.find(item=>item.id===route.view) || boardList[0];
    if(board) activeBoardId=board.id;
  });
  function createBoard(){
    const board=addBoard(layout);
    if(!board){message='Twelve layouts is the maximum.';return;}
    selectBoard(board.id);
  }
  function copyBoard(){
    const board=duplicateBoard(layout, activeBoard?.id||activeBoardId);
    if(!board){message='Twelve layouts is the maximum.';return;}
    selectBoard(board.id);
    message=board.name+' created. Add it to the screen schedule when you want it displayed.';
  }
  function deleteLayout(){
    const board=activeBoard;
    if(!board)return;
    if(boardList.length<2){message='Keep at least one layout.';return;}
    if(!confirm(`Delete ${board.name}? Schedule rules that used it will switch to another layout.`))return;
    if(!removeBoard(layout,board.id)){message='Keep at least one layout.';return;}
    selectBoard(layout.boards?.[0]?.id||'dashboard');
  }
  function renameLayout(name:string){
    const boards=materializeBoards(layout);
    const board=boards.find(item=>item.id===(activeBoard?.id||activeBoardId))||boards[0];
    if(!board)return;
    board.name=name.slice(0,40);
    activeBoardId=board.id;
  }
  function usePreset(view:PresetView){
    const board=addPhotoPreset(layout, view);
    if(!board){message='Twelve layouts is the maximum.';return;}
    activeBoardId=board.id;
    void navigate({widget:'',view});
  }
  let addMenu=$state(false);
  let addMenuButton=$state<HTMLButtonElement>();
  function closeAddMenu(focusButton=false){addMenu=false;if(focusButton)addMenuButton?.focus();}
  function onAddMenuKey(event:KeyboardEvent){
    if(!addMenu)return;
    if(event.key==='Escape'){event.preventDefault();closeAddMenu(true);return;}
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp'&&event.key!=='Home'&&event.key!=='End')return;
    const items=[...document.querySelectorAll<HTMLButtonElement>('#add-layout-menu [role="menuitem"]')];
    if(!items.length)return;
    event.preventDefault();
    const current=items.indexOf(document.activeElement as HTMLButtonElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:event.key==='ArrowDown'?(current<0?0:(current+1)%items.length):(current<0?items.length-1:(current-1+items.length)%items.length);
    items[next]?.focus();
  }
  function onAddMenuPointer(event:PointerEvent){
    if(!addMenu)return;
    const root=document.querySelector('.add-layout');
    if(root&&!root.contains(event.target as Node))addMenu=false;
  }
  async function toggleAddMenu(){
    addMenu=!addMenu;
    if(!addMenu)return;
    await tick();
    document.querySelector<HTMLButtonElement>('#add-layout-menu [role="menuitem"]')?.focus();
  }
  async function chooseLayout(kind:'blank'|PresetView){
    addMenu=false;
    if(kind==='blank')createBoard();
    else usePreset(kind);
    await tick();
    const input=document.querySelector<HTMLInputElement>('input[aria-label="Layout name"]');
    input?.focus();
    input?.select();
  }
  function editOnGrid(){
    if(!activeBoard?.face)return;
    syncBoards();
    delete activeBoard.face;
    delete activeBoard.preset;
  }
  async function newSurface(){
    if(!surfaceId){
      if(dirty&&!confirm('Discard unsaved changes?'))return;
      resetSurface();
      await navigate(normalizeRoute({...route,tab:'layout',widget:'',inspector:'widget',view:''}),true);
      message='New surface.';return;
    }
    if(await navigate({surface:'new',tab:'layout',widget:'',inspector:'widget',view:''}))message='New surface.';
  }
  async function createDisplay(){
    busy=true;error='';
    try{if(dirty||!surfaceId)await save();const result=await pb.send(`/api/frame/devices/${surfaceId}`,{method:'POST'});displaySecret=new URLSearchParams({email:result.email,password:result.password}).toString();displayForcesSnapshot=result.eink===true;devices=await pb.collection('devices').getFullList({filter:pb.filter('dashboard = {:id}',{id:surfaceId})});}
    catch(e){error=errorMessage(e);}finally{busy=false;}
  }
  async function revoke(device:RecordModel){
    if(!confirm('Revoke this display? It will need a new display link to reconnect.'))return;
    try{await pb.collection('devices').delete(device.id);devices=devices.filter(d=>d.id!==device.id);displaySecret='';displayForcesSnapshot=false;message='Display access revoked.';}catch(e){error=errorMessage(e);}
  }
  async function copyLink(value:string,label:string){try{await navigator.clipboard.writeText(value);message=label;}catch{message='Copy the link from the text field.';}}
  function logout(){if(dirty&&!confirm('Sign out and discard unsaved changes?'))return;pb.authStore.clear();}
  function beforeUnload(event:BeforeUnloadEvent){if(dirty){event.preventDefault();event.returnValue='';}}
</script>

<svelte:head><title>Frame Dashboard · Editor</title><meta name="robots" content="noindex,nofollow" /></svelte:head>
<svelte:window onbeforeunload={beforeUnload} onkeydown={onAddMenuKey} onpointerdown={onAddMenuPointer} />
{#if user && surfaceId && !opening}{#key `${user.id}:${surfaceId}`}<DoorAlert {pb} {surfaceId}/>{/key}{/if}
{#if !user}<Login />{:else}
<div class="editor-shell">
  <header class="topbar"><a href="/editor/layout" class="brand" onclick={e=>{e.preventDefault();void navigate({tab:'layout'});}}><span class="brand-mark"><Icon name="frame" size={23} /></span><span class="brand-wordmark">Frame<span>Dashboard</span></span></a><div class="surface-picker"><label class="sr-only" for="surface-picker">Choose surface</label><select id="surface-picker" value={surfaceId} onchange={async e=>{const select=e.currentTarget;await openSurface(select.value);select.value=surfaceId;}} disabled={busy||opening}>{#if !surfaceId}<option value="">New surface</option>{/if}{#each surfaces as surface}<option value={surface.id}>{surface.title}</option>{/each}</select><button class="quiet" onclick={newSurface} disabled={busy||opening} aria-label="Create surface"><Icon name="plus" size={15} /> New</button></div><span class="save-state" class:unsaved={dirty} class:published={!dirty&&!hasUnpublished}>{dirty?'Unsaved changes':hasUnpublished?'Draft · not published':'Published'}</span><div class="top-actions"><button onclick={saveDraft} disabled={busy||opening}><Icon name="save" size={16} />{busy?'Working…':'Save draft'}</button><button class="primary" onclick={publish} disabled={busy||opening}><Icon name="publish" size={16} />Publish surface</button><button class="quiet signout" onclick={logout}>Sign out</button></div></header>
  <nav class="tabs" aria-label="Workspace"><div>{#each [['layout','Layout'],['schedule','Schedule'],['photos','Photos'],['displays','Displays'],['integrations','Integrations']] as [value,label]}<button class:active={tab===value} class:home={value==='layout'} aria-current={tab===value?'page':undefined} onclick={()=>void navigate({tab:value as typeof tab})} disabled={busy||opening}><Icon name={value as 'layout'|'schedule'|'photos'|'displays'|'integrations'} size={16} />{label}</button>{/each}</div><span>{surfaces.length} surface{surfaces.length===1?'':'s'} · {eink?`${panel.width} × ${panel.height} e-ink`:'1920 × 1080 preview'}</span></nav>
  {#if error}<div class="banner error" role="alert">{error}<button class="quiet" onclick={()=>error=''} aria-label="Dismiss error">Dismiss</button></div>{/if}
  {#if message}<div class="banner" role="status">{message}<button class="quiet" onclick={()=>message=''} aria-label="Dismiss message">Dismiss</button></div>{/if}
  {#if opening}<div class="loading" role="status">Opening your workspace…</div>
  {:else if tab==='schedule'}{#key surfaceId}<ScheduleSettings bind:layout oncustomize={()=>void navigate({tab:'layout'})}/>{/key}
  {:else if tab==='photos'}<Photos onchanged={loadPhotos} bind:album={()=>route.album,value=>{void navigate({album:value});}} />
  {:else if tab==='displays'}
    <section class="settings-page"><h1>Displays</h1><p>Pair a browser or photo frame with <strong>{title}</strong>. Displays can read its published layout, never your drafts or editor settings.{#if boundEink} This surface opens as the e-ink panel at its saved size.{/if}</p><button class="primary" onclick={createDisplay} disabled={busy}>Create private display link</button>
    {#if displayLink}<div class="link-panel"><label>{displaySnapshot?'Paste this link into the e-ink panel':'Open this link on the display'}<input readonly value={displayLink} onclick={e=>e.currentTarget.select()} /></label><div><button onclick={()=>copyLink(displayLink,'Display link copied. Keep it private.')}>Copy link</button><a class="button" href={displayLink} target="_blank" rel="noreferrer">Open display</a></div><p>{displaySnapshot?'Shown only now. Paste it into the panel as-is. Anyone with this link can pair a screen. Revoke it below if shared accidentally.':'Shown only now. Anyone with this link can pair a screen. Revoke it below if shared accidentally.'}</p></div>{/if}
    <h2>Paired displays</h2>{#each devices as device}<div class="device-row"><div><strong>{device.label}</strong><span>{device.id}</span></div><button onclick={()=>revoke(device)}>Revoke access</button></div>{:else}<p>No displays paired yet. Create a link to get started.</p>{/each}
    <p class="hint">The frame still runs the original demo. We won’t change its saved URL without your approval.</p>
    <Household/>
  </section>
  {:else if tab==='integrations'}
    <section class="settings-page"><h1>Integrations</h1><p>Connect read-only Google calendars, configure weather, or set up the experimental Eufy bridge.</p><CalendarConnection/><dl class="integration-list"><div><dt>Drive time</dt><dd>Set a route in Shared preferences. Traffic estimates require Google Routes API access, billing and a server API key.</dd></div><div><dt>Weather</dt><dd>Available · add a Weather widget, choose a place and temperature units. Powered by Open-Meteo; no API key required for personal use.</dd></div></dl>
    {#key surfaceId}<DoorSettings {surfaceId}/>{/key}
  </section>
  {:else}
    <div class="workspace">
      {#if true}<aside class="widget-library"><h2>{eink?'E-ink widgets':'Make room.'}</h2><p class="muted">{eink?'Built for this panel. Photos stay on color displays.':'Add something useful.'}</p><div class="widget-list">{#each catalog as item}<button class:dragging={dragType===item.type} draggable="true" onclick={()=>{if(ignoreShelfClick){ignoreShelfClick=false;return;}add(item.type);}} ondragstart={event=>{ignoreShelfClick=true;dragType=item.type;event.dataTransfer?.setData('text/plain',item.type);if(event.dataTransfer)event.dataTransfer.effectAllowed='copy';}} ondragend={()=>{dragType='';setTimeout(()=>{ignoreShelfClick=false;},0);}}><span class="widget-icon" class:clock={item.type==='clock'} class:photos={item.type==='photos'} class:note={item.type==='note'} class:countdown={item.type==='countdown'} class:weather={item.type==='weather'} class:events={item.type==='events'} class:commute={item.type==='commute'}><Icon name={item.type} size={21} /></span><span class="widget-copy"><span>{item.title}</span><small>{item.description}</small></span><span class="add-symbol"><Icon name="plus" size={15} /></span></button>{/each}</div><div class="library-bottom"><Icon name="pointer" size={22} />{#if eink}<strong>What you see is the panel.</strong><p>Drag widgets to move them. Drag the edges or corner to resize.</p><p>Column, row, and size are also in the settings. This is the same drawing the display uses.</p>{:else}<strong>A canvas for everyday.</strong><p>Drag a widget from this list onto the canvas, or click it to add it. On the canvas, drag to move and use an edge to resize.</p><p>Use the inspector for precise sizes, or focus a resize handle and use the arrow keys.</p>{/if}</div></aside>{/if}
      <main class="canvas-workspace"><div class="canvas-heading"><div><label class="sr-only" for="surface-title">Surface name</label><input id="surface-title" class="title-input" maxlength="100" bind:value={title} /><p>{hasUnpublished?'Unpublished draft.':'This is the published layout for this surface.'}</p></div><button class="quiet" class:pressed={inspector==='theme'} onclick={()=>{if(activeBoard?.face)document.querySelector('.inspector')?.scrollIntoView({block:'start',behavior:'instant'});else void navigate({inspector:inspector==='theme'?'widget':'theme'});}}><Icon name="style" size={16} />{activeBoard?.face?'View settings':'Surface style'}</button></div><div class="preset-picker"><label>Surface type<select aria-label="Surface type" value={eink?'eink':'normal'} onchange={setKind}><option value="normal">Color display</option><option value="eink">E-ink panel</option></select></label>{#if eink}<label>Panel size<select aria-label="E-ink panel size" value="{panel.width}x{panel.height}" onchange={setPanel}>{#each einkSizes as size}<option value="{size.width}x{size.height}">{size.width} × {size.height}</option>{/each}</select></label><p class="hint">The preview and the paired display use this size. Drag a widget to move it, or click it to edit.</p>{:else}<p class="hint">{#if unscheduled}<strong>{activeBoard?.name} is outside the schedule.</strong> Add it to a rule to show it on the frame.{:else}The schedule controls which screens appear on the frame. Selecting a layout changes the editor preview only.{/if}</p><button onclick={()=>void navigate({tab:'schedule'})}><Icon name="schedule" size={16}/>Edit screen schedule</button>{/if}</div>{#if !eink}<div class="layout-bar"><div class="layout-switch"><div class="layout-list" role="group" aria-label="Custom layouts">{#each boardList as board (board.id)}<button type="button" class:chosen={board.id===activeBoard?.id} aria-pressed={board.id===activeBoard?.id} onclick={()=>selectBoard(board.id)}>{board.name}</button>{/each}</div><div class="add-layout"><button type="button" bind:this={addMenuButton} aria-haspopup="menu" aria-expanded={addMenu} aria-controls="add-layout-menu" onclick={toggleAddMenu}><Icon name="plus" size={14}/> Add layout</button>{#if addMenu}<div id="add-layout-menu" role="menu" aria-label="Add layout"><button type="button" role="menuitem" onclick={()=>chooseLayout('blank')}>Blank</button><button type="button" role="menuitem" onclick={()=>chooseLayout('everyday')}>Photo clock</button><button type="button" role="menuitem" onclick={()=>chooseLayout('forecast')}>Forecast</button><button type="button" role="menuitem" onclick={()=>chooseLayout('calendar')}>Calendar</button></div>{/if}</div></div>{#if activeBoard}<div class="layout-actions"><label>Layout name<input aria-label="Layout name" maxlength="40" value={activeBoard.name} oninput={event=>renameLayout(event.currentTarget.value)} /></label><button type="button" class="quiet" onclick={copyBoard}>Copy screen</button><button type="button" class="quiet" onclick={deleteLayout} disabled={boardList.length<2}>Delete</button></div>{/if}</div>{/if}{#if eink}<div class="eink-fit" bind:clientWidth={einkWidth} style:height="{Math.ceil(panel.height * einkScale)}px"><div class="eink-scale" style:width="{panel.width}px" style:height="{panel.height}px" style:transform="scale({einkScale})"><EinkStage {layout} mode="editor" embedded width={panel.width} height={panel.height} label="E-ink preview" selected={selectedId} onselect={id=>{void navigate({widget:id,inspector:'widget'});}} onmessage={text=>message=text} /></div></div>{:else if activeBoard?.face}<Horizon layout={layoutForFace(layout,activeBoard)} {urls} mode="editor" preview forcedView={activeBoard.face} onposition={(view,region,position)=>{const preset=activeBoard?.preset;if(preset){preset.positions??={};preset.positions[region]=position;} const widget=activeBoard?.widgets.find(item=>region==='driveTime'?item.type==='commute':region==='nextEvent'?item.type==='clock':item.type===region); if(widget){if(region==='nextEvent')widget.settings.nextOverlay=position; else widget.overlay=position;}}}/><div class="preset-sources"><button type="button" onclick={editOnGrid}>Edit widgets on the grid</button><button onclick={()=>document.querySelector('.inspector')?.scrollIntoView({block:'start',behavior:'instant'})}>Edit this view’s settings</button></div><p class="hint">This preset is a normal layout. Drag the overlays here, or edit the widgets on the grid. The photo slideshow and clock stay shared.</p>{:else}<Canvas bind:layout widgets={editingWidgets()} bind:selected={()=>selectedId,value=>{void navigate({widget:value,inspector:'widget'});}} {urls} onmessage={m=>message=m} {dragType} ondrop={(type,x,y)=>add(type,{x,y})} />{/if}<div class="canvas-footer"><span>{eink ? `${panel.width} × ${panel.height} e-ink panel` : activeBoard?.face ? `${activeBoard.name} · photo preset` : `${activeBoard?.name || 'Dashboard'} · 12 columns × 8 rows`}</span>{#if surfaceId&&!dirty}<a href={`/preview?surface=${encodeURIComponent(surfaceId)}`} target="_blank" rel="noreferrer">Open full-screen preview</a>{:else}<span>Save draft for full-screen preview</span>{/if}</div><div class="publish-note"><span class="status-dot" aria-hidden="true"></span><p>{unscheduled?'This screen will stay off the frame until you schedule it and publish.':hasUnpublished?'Changes stay here until you publish.':'Published layout · ready for paired displays.'}</p></div></main>
      <aside class="inspector"><div class="inspector-heading"><h2>{activeBoard?.face ? 'View settings' : inspector==='theme'?'Surface style':'Widget settings'}</h2>{#if !activeBoard?.face&&selected&&inspector==='widget'}<span>{selected.type==='commute'?'Drive time':selected.type}</span>{/if}</div>
        {#if !eink}<SeasonalSettings bind:theme={layout.theme}/>{/if}
        {#if eink && inspector==='theme'}
          <p class="muted">E-ink surfaces keep their own widgets. The panel size above is what the display renders.</p>
        {:else if activeBoard?.face}
          <h3>{activeBoard.name}</h3>
          {#if activeBoard.preset}{#key activeBoard.id}<PresetSettingsPanel bind:settings={activeBoard.preset} view={editingView}/>{/key}{/if}
          {#if layout.preferences}<SharedSettings bind:preferences={layout.preferences} {photos} {urls}/>{/if}
        {:else if inspector==='theme'}
          {#if layout.preferences}<SharedSettings bind:preferences={layout.preferences} {photos} {urls} background={false}/>{/if}
          <p class="muted">One device-widget design, shared by editor, preview and display.</p>
          <div class="color-fields">{#each [['background','Background'],['surface','Widget background'],['foreground','Text'],['accent','Accent']] as [key,label]}<label>{label}<input type="color" aria-label={label} bind:value={layout.theme[key as 'background'|'surface'|'foreground'|'accent']} /></label>{/each}</div><label>Corners<select aria-label="Corners" value={layout.theme.radius===0?'square':'rounded'} onchange={e=>layout.theme.radius=e.currentTarget.value==='square'?0:24}><option value="rounded">Rounded</option><option value="square">Square</option></select></label><label>Spacing<select bind:value={layout.theme.gap}>{#each [0,8,16,24,32] as value}<option {value}>{value} px</option>{/each}</select></label><button onclick={()=>{layout.theme={...initialLayout().theme,holiday:layout.theme.holiday,effects:layout.theme.effects,presentation:layout.theme.presentation,horizonView:layout.theme.horizonView};}}>Reset dashboard style</button>
        {:else if selected}
          {#if selected.type === 'photos'}<label class="checkbox"><input type="checkbox" checked={selected.settings.holidayArtwork !== false} onchange={e=>{selected.settings.holidayArtwork=e.currentTarget.checked;}} /> Seasonal photo surround</label>{/if}
          <label>Title<input maxlength="100" bind:value={selected.settings.title} /></label><fieldset><legend>Position & size</legend><div class="dimensions">{#each [['x','Column',12],['y','Row',8],['w','Width',12],['h','Height',8]] as [key,label,max]}<label>{label}<input type="number" min="1" {max} value={selected[key as 'x'|'y'|'w'|'h']+(key==='x'||key==='y'?1:0)} onchange={e=>resize(key as 'x'|'y'|'w'|'h',e)} /></label>{/each}</div></fieldset>
          {#if selected.type==='clock'}<ClockSettings bind:settings={layout.preferences!.clock!}/>
          {:else if selected.type==='note'}<label>Event date (optional)<input type="date" bind:value={selected.settings.date}/></label><label>Message<textarea rows="7" maxlength="4000" bind:value={selected.settings.text}></textarea></label>
          {:else if selected.type==='weather'}{#key selected.id}<WeatherSettings bind:settings={layout.preferences!.weather}/>{/key}
          {:else if selected.type==='commute'}{#key selected.id}<CommuteSettings bind:settings={layout.preferences!.commute!} clock={surfaceClock(layout)}/>{/key}
          {:else if selected.type==='calendar'}{#key selected.id}<CalendarSettings bind:settings={selected.settings}/>{/key}
          {:else if selected.type==='countdown'}<label>Count down to<input type="date" bind:value={selected.settings.target} /></label>
          {:else if selected.type==='events'}<fieldset><legend>Dates · {selected.settings.events?.length || 0} of 8</legend>{#each selected.settings.events || [] as event, index (index)}<label>Date<input type="date" bind:value={event.date} /></label><label>Title<input maxlength="80" bind:value={event.title} /></label><button type="button" onclick={()=>{selected.settings.events=(selected.settings.events||[]).filter((_,item)=>item!==index);}}>Remove event</button>{/each}<button type="button" onclick={()=>{const events=selected.settings.events||[]; if(events.length>=8)return; selected.settings.events=[...events,{date:new Date(Date.now()+86400000).toISOString().slice(0,10),title:''}];}}>Add event</button></fieldset>
          {:else if selected.type==='photos'}<label>Seasonal photo treatment<select aria-label="Seasonal photo treatment" value={selected.settings.photoTreatment || ''} onchange={e=>{selected.settings.photoTreatment=e.currentTarget.value as NonNullable<typeof selected.settings.photoTreatment> || undefined;}}><option value="">Follow holiday</option><option value="frame">Haunted picture frame</option><option value="filmstrip">Horror filmstrip</option><option value="window">House-window photograph</option><option value="mantel">Christmas mantel frame</option><option value="wrapped">Wrapped photograph</option><option value="tree">Photos on the tree</option></select></label><label>Photo presentation<select aria-label="Photo presentation" value={selected.settings.photoStyle || 'full-bleed'} onchange={e=>{selected.settings.photoStyle=e.currentTarget.value as 'full-bleed'|'polaroid';}}><option value="full-bleed">Full bleed</option><option value="polaroid">Polaroid</option></select></label><label>Change photo every<select bind:value={selected.settings.interval}>{#each [5,10,15,30,60,300] as value}<option {value}>{value<60?`${value} seconds`:`${value/60} minute${value===60?'':'s'}`}</option>{/each}</select></label><label>Image fit<select bind:value={selected.settings.fit}><option value="cover">Fill & crop</option><option value="contain">Fit whole photo</option></select></label><label class="checkbox"><input type="checkbox" bind:checked={selected.settings.shuffle} /> Shuffle photos</label><fieldset class="photo-selection"><legend>Slideshow photos · {selected.settings.photoIds?.length||0}</legend>{#each photos as photo}<label><input type="checkbox" value={photo.id} bind:group={selected.settings.photoIds} /><img src={urls[photo.id]} alt="" /><span>{photo.caption||'Untitled photo'}</span></label>{:else}<p class="hint">Upload your first photos in the Photos tab.</p>{/each}</fieldset>
          {/if}<button class="danger remove-widget" onclick={removeSelected}><Icon name="trash" size={15} />Remove widget</button>
        {:else}<div class="inspector-empty"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="m5 3 14 9-7 1-3 7z"/></svg><h3>Select a widget</h3><p>Select a widget on the canvas to change its content, size and position.</p><button onclick={()=>void navigate({inspector:'theme'})}>Customize surface style</button></div>{/if}
      </aside>
    </div>
  {/if}
</div>
{/if}

<style>
  .eink-fit { width:100%; overflow:hidden; background:#d7d2c8; }
  .eink-scale { transform-origin:top left; }
  .preset-picker { display:flex;align-items:end;justify-content:space-between;gap:16px;margin-bottom:20px;flex-wrap:wrap; }
  .layout-bar { display:flex; flex-wrap:wrap; align-items:end; justify-content:space-between; gap:12px 16px; margin:0 0 16px; }
  .layout-switch { display:flex; flex-wrap:wrap; align-items:center; gap:8px; flex:1; min-width:0; }
  .layout-list { display:flex; flex-wrap:wrap; gap:6px; }
  .layout-list button { background:var(--panel); border-color:var(--line); color:var(--muted); border-radius:999px; font-weight:550; }
  .layout-list button.chosen { background:var(--accent); border-color:var(--accent); color:#fff; font-weight:650; }
  .add-layout { position:relative; }
  .add-layout > button { background:transparent; border-style:dashed; border-color:var(--accent); color:var(--accent); font-weight:650; }
  .add-layout > button:hover { background:var(--accent-soft); }
  #add-layout-menu { position:absolute; top:calc(100% + 6px); left:0; z-index:6; min-width:196px; padding:6px; background:var(--panel); border:1px solid var(--line); border-radius:8px; box-shadow:0 10px 28px #1737461f; display:grid; }
  #add-layout-menu button { justify-content:flex-start; width:100%; border:0; background:transparent; border-radius:6px; }
  #add-layout-menu button:hover, #add-layout-menu button:focus-visible { background:var(--accent-soft); color:#066f75; }
  .layout-actions { display:flex; flex-wrap:wrap; align-items:end; gap:8px; }
  .layout-actions label { display:grid; gap:6px; font-size:12px; }
  .layout-actions input { width:min(220px,70vw); }
  .widget-list button.dragging { border-color:var(--accent); background:var(--accent-soft); }
  .preset-picker label { display:grid;gap:8px;font-size:13px; }
  .preset-sources { display:flex;gap:8px;flex-wrap:wrap;margin:16px 0; }
  .editor-shell { min-height:100vh; }
  .topbar { min-height:80px; display:flex; align-items:center; gap:24px; padding:16px 28px; background:var(--panel); border-bottom:1px solid var(--line); }
  .brand { display:flex; align-items:center; gap:10px; color:var(--ink); text-decoration:none; white-space:nowrap; }
  .brand-mark { display:grid; place-items:center; width:38px; height:42px; border-radius:10px; background:var(--accent); color:#fff; }
  .brand-wordmark { font-size:21px; font-weight:700; line-height:1.15; letter-spacing:-.04em; }
  .brand-wordmark > span { display:block; font-size:10px; line-height:1.6; letter-spacing:.025em; color:var(--muted); font-weight:500; }
  .surface-picker { display:flex; align-items:center; gap:7px; padding-left:24px; border-left:1px solid var(--line); }
  .surface-picker select { max-width:220px; min-width:165px; background:var(--field); }
  .surface-picker .quiet { color:var(--muted); }
  .top-actions { display:flex; align-items:center; gap:8px; margin-left:auto; }
  .signout { margin-left:6px; color:var(--muted); }
  .save-state { display:flex; align-items:center; gap:7px; font-size:11px; color:var(--muted); white-space:nowrap; }
  .save-state::before { content:''; width:6px; height:6px; border-radius:50%; background:#8b9f9c; }
  .save-state.unsaved::before { background:#b48034; }
  .save-state.published::before { background:var(--accent); }
  .tabs { min-height:55px; display:flex; justify-content:space-between; align-items:center; padding:0 28px; background:var(--panel); border-bottom:1px solid var(--line); }
  .tabs > div { display:flex; height:55px; gap:6px;max-width:100%;overflow-x:auto; }
  .tabs button { flex:none;position:relative; padding:0 16px; border:0; background:none; border-radius:0; color:var(--muted); gap:8px; }
  .tabs button::after { content:''; position:absolute; left:16px; right:16px; bottom:-1px; height:2px; background:transparent; }
  .tabs button:hover { color:var(--ink); background:var(--field); }
  .tabs button.home { color:var(--accent); font-weight:650; background:var(--accent-soft); }
  .tabs button.active { color:var(--accent); font-weight:650; }
  .tabs button.active::after { background:var(--accent); }
  .tabs > span { font-size:11px; color:var(--muted); }
  .banner { margin:0; padding:10px 24px; background:#e5f2ef; display:flex; justify-content:space-between; gap:16px; align-items:center; font-size:13px; }
  .banner.error { background:#fff0eb; }
  .workspace { display:grid; grid-template-columns:224px minmax(300px,1fr) 288px; min-height:calc(100vh - 135px); }
  .widget-library { background:var(--panel); border-right:1px solid var(--line); padding:30px 16px; display:flex; flex-direction:column; }
  h2 { margin:0; font-size:20px; font-weight:600; letter-spacing:-.025em; }
  .widget-library > h2 { padding:0 6px; font-size:18px; }
  .muted { color:var(--muted); font-size:12px; line-height:1.7; }
  .widget-library > .muted { padding:0 6px; margin:8px 0 0; }
  .widget-list { margin-top:25px; display:grid; gap:8px; }
  .widget-list button { display:flex; align-items:center; justify-content:start; position:relative; padding:14px 10px; gap:11px; text-align:left; background:var(--field); border-color:transparent; border-radius:10px; min-height:86px; }
  .widget-list button:hover { background:var(--accent-soft); border-color:#b9d7ce; }
  .widget-icon { display:grid; place-items:center; width:34px; height:38px; border-radius:9px; flex:none; }
  .widget-icon.clock { background:var(--clock-tint); color:var(--clock-ink); }
  .widget-icon.photos { background:var(--photo-tint); color:var(--photo-ink); }
  .widget-icon.note { background:var(--note-tint); color:var(--note-ink); }
  .widget-icon.weather { background:var(--countdown-tint); color:var(--countdown-ink); }
  .widget-icon.countdown, .widget-icon.events, .widget-icon.commute { background:var(--countdown-tint); color:var(--countdown-ink); }
  .widget-copy { min-width:0; padding-right:8px; }
  .widget-copy > span { display:block; font-size:12px; font-weight:600; margin-bottom:5px; line-height:1.4; }
  .widget-list small { display:block; color:var(--muted); font-size:10px; line-height:1.6; font-weight:400; }
  .add-symbol { position:absolute; top:12px; right:6px; color:var(--muted); }
  .library-bottom { margin-top:auto; padding:30px 6px 0; }
  .library-bottom > :global(svg) { display:block; margin-bottom:12px; color:var(--accent); }
  .library-bottom strong { font-size:12px; font-weight:600; }
  .library-bottom p { font-size:11px; line-height:1.8; color:var(--muted); }
  .canvas-workspace { padding:38px clamp(24px,3vw,52px); min-width:0; background:var(--workspace); }
  .canvas-heading { display:flex; justify-content:space-between; align-items:center; gap:20px; margin-bottom:32px; }
  .title-input { background:transparent; padding:0 0 2px; font-size:28px; line-height:1.3; letter-spacing:-.035em; border:1px solid transparent; border-radius:0; max-width:100%; width:100%; font-weight:650; min-height:38px; }
  .title-input:hover { background:transparent; border-color:transparent; border-bottom-color:#a1bab5; }
  .title-input:focus { background:transparent; }
  .canvas-heading > div { min-width:0; flex:1; }
  .canvas-heading p { margin:7px 0 0; font-size:12px; color:var(--muted); line-height:1.7; }
  .canvas-heading button { white-space:nowrap; background:var(--panel); border-color:var(--control-line); box-shadow:0 1px 2px #17374605; font-size:12px; }
  .canvas-heading button:hover,.canvas-heading button.pressed { background:var(--accent-soft); border-color:#91b3b0; color:var(--accent); }
  .canvas-footer { display:flex; justify-content:space-between; gap:12px; margin-top:18px; color:var(--muted); font-size:11px; }
  .publish-note { margin-top:30px; display:flex; align-items:center; gap:9px; font-size:11px; color:var(--muted); }
  .status-dot { width:6px; height:6px; background:var(--accent); border-radius:50%; flex:none; }
  .inspector { padding:30px 22px; background:var(--panel); border-left:1px solid var(--line); }
  .inspector-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-bottom:22px; border-bottom:1px solid var(--line); margin-bottom:24px; }
  .inspector-heading h2 { font-size:15px; font-weight:650; letter-spacing:-.015em; }
  .inspector-heading span { font-size:10px; color:var(--muted); text-transform:capitalize; padding:5px 8px; border-radius:6px; background:var(--workspace); }
  .inspector > label { display:grid; gap:9px; margin:22px 0; font-size:12px; font-weight:500; }
  .inspector input:not([type=checkbox]):not([type=color]),.inspector select,.inspector textarea { width:100%; min-width:0; }
  fieldset { border:0; padding:0; margin:26px 0; min-width:0; }
  legend { font-size:12px; font-weight:600; padding:0; margin-bottom:14px; }
  .dimensions { display:grid; grid-template-columns:1fr 1fr; gap:12px; }
  .dimensions label { display:grid; gap:8px; font-size:11px; color:var(--muted); }
  .dimensions input { font-variant-numeric:tabular-nums; }
  .inspector .checkbox { display:flex; align-items:center; gap:8px; }
  .photo-selection { max-height:320px; overflow:auto; }
  .photo-selection label { display:flex; gap:8px; align-items:center; margin:8px 0; font-size:11px; }
  .photo-selection img { width:42px; height:32px; object-fit:cover; border-radius:3px; }
  .photo-selection span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .color-fields label { display:flex; align-items:center; justify-content:space-between; font-size:12px; margin:18px 0; }
  input[type=color] { width:44px; height:32px; padding:3px; cursor:pointer; }
  .remove-widget { margin-top:20px; width:100%; background:transparent; border-color:transparent; font-size:12px; }
  .inspector-empty { padding-top:42px; text-align:center; }
  .inspector-empty svg { color:var(--accent); padding:18px; width:76px; height:76px; border-radius:50%; background:var(--accent-soft); }
  .inspector-empty h3 { font-size:18px; font-weight:550; letter-spacing:-.025em; margin:20px 0 10px; }
  .inspector-empty p { font-size:12px; color:var(--muted); line-height:1.8; margin:0 0 24px; }
  .inspector-empty button { font-size:12px; }
  .settings-page { max-width:900px; margin:0 auto; padding:48px 32px; }
  .settings-page h1 { font-size:36px; font-weight:600; letter-spacing:-.035em; margin:0 0 16px; }
  .settings-page > p { color:var(--muted); line-height:1.8; max-width:70ch; margin-bottom:24px; }
  .settings-page h2 { margin:42px 0 20px; }
  .link-panel { margin-top:28px; padding:24px; border:1px solid var(--line); border-radius:12px; background:var(--panel); }
  .link-panel label { display:grid; gap:10px; font-size:13px; }
  .link-panel input { width:100%; font-size:12px; }
  .link-panel > div { display:flex; gap:10px; margin-top:12px; }
  .link-panel p { font-size:12px; line-height:1.7; color:var(--muted); }
  .device-row { border-top:1px solid var(--line); padding:18px 0; display:flex; justify-content:space-between; align-items:center; gap:16px; }
  .device-row strong { font-size:14px; font-weight:550; }
  .device-row span { display:block; margin-top:6px; font-size:12px; color:var(--muted); }
  .integration-list { margin-top:40px; }
  .integration-list > div { padding:24px 0; border-top:1px solid var(--line); }
  dt { font-size:20px; font-weight:550; }
  dd { color:var(--muted); margin:10px 0 0; line-height:1.7; }
  .loading { min-height:400px; display:grid; place-items:center; color:var(--muted); }
  @media(max-width:1150px) {
    .workspace { grid-template-columns:190px minmax(250px,1fr) 250px; }
    .topbar { gap:14px; padding:16px 20px; } .surface-picker { padding-left:16px; }
    .save-state { display:none; } .canvas-workspace { padding:30px 22px; }
    .title-input { font-size:24px; } .canvas-heading { align-items:start; flex-direction:column; gap:16px; }
    .canvas-heading > div { width:100%; } .widget-library { padding:26px 12px; }
    .widget-list button { padding-left:8px; gap:8px; } .widget-icon { width:29px; height:34px; }
    .widget-copy > span { font-size:11px; } .widget-copy { padding-right:7px; }
    .widget-list small { font-size:10px; } .inspector { padding:26px 18px; }
  }
  @media(max-width:850px) {
    .topbar { flex-wrap:wrap; padding:14px 20px; gap:14px; } .brand-mark { width:34px; height:38px; }
    .top-actions { gap:6px; } .top-actions button { font-size:12px; padding:10px 12px; }
    .surface-picker { margin-left:auto; padding-left:0; border:0; }
    .workspace { grid-template-columns:1fr 260px; }
    .widget-library { grid-column:1/-1; border-right:0; border-bottom:1px solid var(--line); padding:14px 20px; }
    .widget-library h2,.widget-library>.muted,.library-bottom { display:none; }
    .widget-list { display:flex; flex-wrap:wrap; gap:8px; margin:0; }
    .widget-list button { flex:1; min-height:50px; padding:8px 20px 8px 10px; gap:9px; }
    .widget-icon { width:28px; height:30px; border-radius:7px; }
    .widget-copy { padding:0; } .widget-copy > span { margin:0; font-size:11px; }
    .widget-list small { display:none; } .add-symbol { top:50%; transform:translateY(-50%); right:6px; }
    .tabs > span { display:none; }
  }
  @media(max-width:600px) {
    .topbar { gap:14px; padding:16px; } .brand { gap:8px; } .brand-wordmark { font-size:20px; }
    .surface-picker { gap:0; } .surface-picker select { max-width:130px; min-width:90px; font-size:12px; }
    .surface-picker .quiet { gap:3px; padding:9px 8px; font-size:12px; }
    .top-actions { width:100%; margin:0; gap:8px; } .top-actions button { flex:1; padding:10px; }
    .top-actions .signout { flex:0 0 auto; margin-left:0; }
    .tabs { padding:0 10px; } .tabs > div { width:100%; justify-content:space-between; gap:0; }
    .tabs button { padding:0 8px; font-size:12px; gap:6px; }
    .tabs button::after { left:8px; right:8px; }
    .workspace { display:flex; flex-direction:column; } .widget-library { padding:14px 16px; }
    .widget-list { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    .widget-list button { min-height:48px; } .widget-copy > span { font-size:12px; }
    .canvas-workspace { padding:26px 16px 22px; } .canvas-heading { flex-direction:row; gap:12px; margin-bottom:24px; align-items:center; }
    .canvas-heading p { font-size:11px; } .canvas-heading button { padding:9px 10px; font-size:11px; gap:6px; }
    .title-input { font-size:23px; } .canvas-footer { font-size:10px; gap:8px; margin-top:14px; }
    .publish-note { margin-top:20px; font-size:11px; }
    .inspector { border-left:0; border-top:1px solid var(--line); padding:26px 22px; }
    .inspector-empty { padding:12px 0 8px; } .inspector-empty svg { width:60px; height:60px; padding:14px; }
    .settings-page { padding:32px 22px; } .settings-page h1 { font-size:28px; }
    .banner { padding:10px 16px; } .device-row { align-items:start; flex-direction:column; }
  }
  @media(max-width:360px) {
    .top-actions button { padding:10px 7px; gap:5px; font-size:11px; white-space:nowrap; }
    .tabs button { font-size:11px; gap:4px; padding:0 6px; }
  }
</style>
