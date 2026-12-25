<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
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
  import {upgradeSchedule,normalizeHiddenScheduleIntervals,scheduleProblems,screenChoicesFor} from './lib/schedule';
  import EditorSheet from './lib/EditorSheet.svelte';
  import LayoutSchedule from './lib/LayoutSchedule.svelte';
  import {calendarOutcome,rememberCalendarReturn} from './lib/calendar-return';
  import type {CalendarAccount} from './lib/calendar';
  import Photos from './lib/Photos.svelte';
  import PhotoSelection from './lib/PhotoSelection.svelte';
  import { gridPhotoSettings } from './lib/layout';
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

  const workspaceTabs = [
    ['layout','Layout'],
    ['schedule','Schedule'],
    ['photos','Photos'],
    ['share','Share'],
    ['displays','Displays'],
    ['integrations','Integrations'],
  ] as const;

  let { workspace }: { workspace: PageData['workspace'] } = $props();
  let user = $state(pb.authStore.record);
  let surfaces = $state<RecordModel[]>([]); let surfaceId = $state(''); let title = $state('');
  const route = $derived(readEditorLocation(page.url));
  const compact = new MediaQuery('(max-width: 850px)');
  let sheet = $state<'widgets'|'settings'|null>(null);
  let calendarNotice = $state('');
  let resizing = $state(false);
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
  const eink = $derived(layout.theme.kind === 'eink');
  const boardList = $derived(boardsOf(layout));
  const activeBoard = $derived(boardList.find(board=>board.id===activeBoardId) || boardList[0]);
  const calendarScreen = $derived(boardList.find(board=>board.face==='calendar'));
  const canAddCalendarScreen = $derived(!eink && boardList.length<12 && !boardList.some(board=>board.id==='calendar'));
  const calendarFullMessage = 'There’s no room for a calendar widget here. Use a separate Calendar screen.';
  function editingWidgets(): Widget[] { return layout.theme.kind==='eink' ? layout.widgets : (activeBoard?.widgets || layout.widgets); }
  const selectedId = $derived(route.widget);
  let photos = $state<RecordModel[]>([]); let urls = $state<Record<string,string>>({});
  let devices = $state<RecordModel[]>([]); let displaySecret = $state(''); let displayForcesSnapshot = $state(false);
  const tab = $derived(route.tab);
  const inspector = $derived(route.inspector);
  let busy = $state(false); let loading = $state(true); let message = $state('');
  class ScheduleError extends Error {}
  let error = $state<string|ScheduleError>('');
  const bannerError = $derived(error instanceof ScheduleError ? scheduleErrorMessage() : error);
  const opening = $derived(loading || Boolean(navigating.to && navigating.to.url.searchParams.get('surface') !== page.url.searchParams.get('surface')));
  let saved = $state(''); let published = $state(''); let appliedLoadId = '';
  const selected = $derived(editingWidgets().find(w=>w.id===selectedId));
  const inspectorTitle = $derived(activeBoard?.face ? 'View settings' : inspector==='theme'?'Surface style':'Widget settings');
  const editingView = $derived(activeBoard?.face || 'everyday');
  const fingerprint = $derived(JSON.stringify({title,layout}));
  const dirty = $derived(Boolean(user)&&!loading&&fingerprint!==saved);
  const saveBeforeConnect = $derived(dirty || !surfaceId);
  // PocketBase can reorder object keys. Only compare saved snapshots, using
  // the same legacy defaults for a publication as for its editable draft.
  function layoutSnapshot(value:Layout){
    return JSON.stringify(value,(_,item)=>item && typeof item==='object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])) : item);
  }
  const hasUnpublished = $derived(!saved||!published||
    layoutSnapshot(JSON.parse(saved).layout)!==layoutSnapshot(prepareLayout(JSON.parse(published))));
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
  async function loadPhotos(){
    const next = await pb.collection('photos').getFullList({requestKey:null});
    const nextUrls = await photoUrls(pb, next);
    photos = next;
    urls = nextUrls;
  }
  function normalizeRoute(state:EditorLocation):EditorLocation {
    return {...state,surface:surfaceId||'new',widget:editingWidgets().some(widget=>widget.id===state.widget)?state.widget:''};
  }
  function resetSurface(){
    sheet=null;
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
          sheet=null;
          surfaceId=next.record.id;title=next.record.title;layout=prepareLayout(structuredClone(next.record.draft));
          activeBoardId=boardsOf(layout).find(board=>page.url.searchParams.has('view')&&board.id===readEditorLocation(page.url).view)?.id||boardsOf(layout)[0]?.id||'dashboard';
          saved=JSON.stringify({title,layout});
        }
        published=next.published;devices=next.devices;
      }else{resetSurface();if(!surfaces.length)title='My first surface';}
      loading=false;
      const outcome=calendarOutcome(page.url);
      calendarNotice='';
      if(outcome&&!next.notice){
        const showPicker=route.tab==='layout'&&(activeBoard?.face==='calendar'||selected?.type==='calendar');
        const notice=outcome==='connected'?(showPicker?'Google Calendar connected. Choose the calendars to show.':'Google Calendar connected.')
          :outcome==='cancelled'?'Google sign-in cancelled. Your draft is safe.':'Google Calendar could not connect. Your draft is safe.';
        if(showPicker){
          calendarNotice=notice;
          if(compact.current)sheet='settings';
        }else message=notice;
      }
      const canonical=editorLocationURL(page.url,normalizeRoute(readEditorLocation(page.url)));
      if(canonical.href!==page.url.href)void goto(canonical,{replace:true,reset:false});
    });
  });
  beforeNavigate(navigation=>{
    if(!user||navigation.willUnload)return;
    const target=navigation.to?.url;
    const inEditor=target&&/^\/editor(?:\/(?:schedule|layout|photos|share|displays|integrations))?\/?$/.test(target.pathname);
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
  function scheduleErrorMessage(){
    if(!layout.schedule)return '';
    const allowed=layout.theme.kind==='eink'?undefined:screenChoicesFor(layout).map(choice=>choice.id);
    const problems=scheduleProblems(layout.schedule,allowed);
    return problems.length?'Check Schedule. '+problems.join(' '):'';
  }
  function reportSaveError(cause:unknown){
    if(cause instanceof ScheduleError){
      error=cause;
      document.querySelector<HTMLElement>('.schedule-page [aria-invalid="true"], .schedule-page fieldset[aria-describedby] button')?.focus();
    }else error=errorMessage(cause);
  }
  async function save(){
    if(!title.trim())throw new Error('Give this surface a name first.');
    syncBoards();
    if(layout.boards?.some(board=>!board.name.trim()))throw new Error('Give each layout a name.');
    if(layout.schedule){
      normalizeHiddenScheduleIntervals(layout.schedule);
      const problem=scheduleErrorMessage();
      if(problem)throw new ScheduleError(problem);
    }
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
  async function saveDraft(){busy=true;error='';message='';try{await save();message='Draft saved. Your displays are unchanged.';}catch(e){reportSaveError(e);}finally{busy=false;}}
  async function connectCalendar(account?:CalendarAccount,label=''){
    if(busy||opening||!user)throw new Error('Wait for the current changes to finish saving.');
    busy=true;
    error='';message='';calendarNotice='';
    const editor=user.id;
    try{
      if(saveBeforeConnect)await save();
      const destination=normalizeRoute(route);
      const result=await pb.send<{url:string}>('/api/frame/calendar/connect',{
        method:'POST',body:account?{connection:account.id}:{label},
      });
      if(dirty||user?.id!==editor||surfaceId!==destination.surface||tab!==destination.tab||
        route.view!==destination.view||route.widget!==destination.widget){
        throw new Error('The editor changed while connecting. Review your draft and try again.');
      }
      try{rememberCalendarReturn(sessionStorage,editor,destination);}
      catch{throw new Error('Allow storage for this tab so you can return to this screen after sign-in.');}
      window.location.assign(result.url);
    }finally{busy=false;}
  }
  async function publish(){
    busy=true;error='';message='';
    try{const record=await save();const result=await pb.send(`/api/frame/publish/${surfaceId}`,{method:'POST'});published=JSON.stringify(record.draft);message=`Published revision ${result.revision}. Connected displays will update.`;}
    catch(e){reportSaveError(e);}finally{busy=false;}
  }
  async function selectWidget(id:string){
    await navigate({widget:id,inspector:'widget'});
    await tick();
    showSettings();
  }
  function showSettings(){
    if(compact.current)sheet='settings';
    else document.querySelector('.inspector')?.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  async function openStyle(){
    if(!activeBoard?.face){
      await navigate({inspector:!compact.current&&inspector==='theme'?'widget':'theme'});
    }
    showSettings();
  }
  function inspectWidget(){
    if(compact.current){
      resizing=false;
      sheet='settings';
    }
  }
  function add(type:WidgetType, at?:{x:number;y:number}){
    sheet=null;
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
      message=type==='calendar'&&(calendarScreen||canAddCalendarScreen)
        ? calendarFullMessage
        : `No 4 × ${height} space available. Resize or remove a widget on this layout first.`;
      window.scrollTo({top:0,behavior:'instant'});return;
    }
    const widget=newWidget(type,position.x,position.y);widgets.push(widget);if(activeBoard?.face)editOnGrid();
    void selectWidget(widget.id);
  }
  function removeSelected(){
    sheet=null;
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
  async function openCalendarScreen(){
    const board=calendarScreen ?? (canAddCalendarScreen?addPhotoPreset(layout,'calendar'):null);
    if(!board)return;
    await selectBoard(board.id);
    await tick();
    showSettings();
  }
  function selectBoard(id:string){
    if(message===calendarFullMessage)message='';
    calendarNotice='';sheet=null;
    activeBoardId=id;
    return navigate({widget:'',view:id,inspector:'widget'});
  }
  $effect(()=>{
    if(!compact.current||tab!=='layout'||!user)sheet=null;
    if(!compact.current||tab!=='layout'||!selected||sheet)resizing=false;
  });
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
    if(layout.schedule)normalizeHiddenScheduleIntervals(layout.schedule);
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
    selectBoard(board.id);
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
    if(compact.current)return;
    const input=document.querySelector<HTMLInputElement>('input[aria-label="Layout name"]');
    input?.focus({preventScroll:true});
    input?.select();
  }
  function editOnGrid(){
    if(!activeBoard?.face)return;
    syncBoards();
    const backdrop = activeBoard.widgets.find(widget => widget.backdrop);
    if (backdrop && layout.preferences) backdrop.settings = gridPhotoSettings(layout.preferences.photos);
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
    catch(e){reportSaveError(e);}finally{busy=false;}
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
  <header class="topbar"><a href="/editor/layout" class="brand" onclick={e=>{e.preventDefault();void navigate({tab:'layout'});}}><span class="brand-mark"><Icon name="frame" size={23} /></span><span class="brand-wordmark">Frame<span>Dashboard</span></span></a><div class="surface-picker"><label class="sr-only" for="surface-picker">Choose surface</label><select id="surface-picker" value={surfaceId} onchange={async e=>{const select=e.currentTarget;await openSurface(select.value);select.value=surfaceId;}} disabled={busy||opening}>{#if !surfaceId}<option value="">New surface</option>{/if}{#each surfaces as surface}<option value={surface.id}>{surface.title}</option>{/each}</select><button class="quiet" onclick={newSurface} disabled={busy||opening} aria-label="Create surface"><Icon name="plus" size={15} /> New</button></div><span class="save-state" aria-live="polite" class:unsaved={dirty} class:published={!dirty&&!hasUnpublished}>{dirty?'Unsaved changes':hasUnpublished?'Draft · not published':'Published'}</span><div class="top-actions"><button onclick={saveDraft} disabled={busy||opening}><Icon name="save" size={16} />{busy?'Working…':'Save draft'}</button><button class="primary" onclick={publish} disabled={busy||opening}><Icon name="publish" size={16} />Publish surface</button></div><button class="quiet signout" onclick={logout}>Sign out</button></header>
  <nav class="tabs" aria-label="Workspace"><div>{#each workspaceTabs as [value,label]}<button class:active={tab===value} aria-current={tab===value?'page':undefined} onclick={()=>void navigate({tab:value})} disabled={busy||opening}><Icon name={value} size={16} />{label}</button>{/each}</div><span>{surfaces.length} surface{surfaces.length===1?'':'s'} · {eink?`${panel.width} × ${panel.height} e-ink`:'1920 × 1080 preview'}</span></nav>
  {#if bannerError}<div class="banner error" role="alert">{bannerError}<button class="quiet" onclick={()=>error=''} aria-label="Dismiss error">Dismiss</button></div>{/if}
  {#if message && (message!==calendarFullMessage || (tab==='layout' && (calendarScreen||canAddCalendarScreen)))}
    <div class="banner" role="status">
      {message}
      <div class="banner-actions">
        {#if message===calendarFullMessage}
          <button type="button" onclick={openCalendarScreen}>{calendarScreen?'Open Calendar screen':'Add Calendar screen'}</button>
        {/if}
        <button class="quiet" onclick={()=>message=''} aria-label="Dismiss message">Dismiss</button>
      </div>
    </div>
  {/if}
  {#if opening}<div class="loading" role="status">Opening your workspace…</div>
  {:else if tab==='schedule'}{#key surfaceId}<ScheduleSettings bind:layout oncustomize={()=>void navigate({tab:'layout'})}/>{/key}
  {:else if tab==='photos'}
    {#key surfaceId}
      <Photos bind:layout {photos} {urls} onchanged={loadPhotos} boardId={activeBoard?.id} widgetId={selectedId}
        bind:album={()=>route.album,value=>{void navigate({album:value});}} />
    {/key}
  {:else if tab==='share'}
    <section class="settings-page"><h1>Share frames</h1><Household /></section>
  {:else if tab==='displays'}
    <section class="settings-page"><h1>Displays</h1><p>Pair a browser or photo frame with <strong>{title}</strong>. Displays can read its published layout, never your drafts or editor settings.{#if boundEink} This surface opens as the e-ink panel at its saved size.{/if}</p><button class="primary" onclick={createDisplay} disabled={busy}>Create private display link</button>
    {#if displayLink}<div class="link-panel"><label>{displaySnapshot?'Paste this link into the e-ink panel':'Open this link on the display'}<input readonly value={displayLink} onclick={e=>e.currentTarget.select()} /></label><div><button onclick={()=>copyLink(displayLink,'Display link copied. Keep it private.')}>Copy link</button><a class="button" href={displayLink} target="_blank" rel="noreferrer">Open display</a></div><p>{displaySnapshot?'Shown only now. Paste it into the panel as-is. Anyone with this link can pair a screen. Revoke it below if shared accidentally.':'Shown only now. Anyone with this link can pair a screen. Revoke it below if shared accidentally.'}</p></div>{/if}
    <h2>Paired displays</h2>{#each devices as device}<div class="device-row"><div><strong>{device.label}</strong><span>{device.id}</span></div><button onclick={()=>revoke(device)}>Revoke access</button></div>{:else}<p>No displays paired yet. Create a link to get started.</p>{/each}
    <p>To invite people to help manage your frames, open Share.</p>
    <button onclick={()=>void navigate({tab:'share'})} disabled={busy||opening}><Icon name="share" size={16} />Open Share</button>
  </section>
  {:else if tab==='integrations'}
    <section class="settings-page"><h1>Integrations</h1><p>Connect read-only Google calendars, configure weather, or set up the experimental Eufy bridge.</p><CalendarConnection onconnect={connectCalendar} {saveBeforeConnect}/><dl class="integration-list"><div><dt>Drive time</dt><dd>Set a route in Shared preferences. Traffic estimates require Google Routes API access, billing and a server API key.</dd></div><div><dt>Weather</dt><dd>Available · add a Weather widget, choose a place and temperature units. Powered by Open-Meteo; no API key required for personal use.</dd></div></dl>
    {#key surfaceId}<DoorSettings {surfaceId}/>{/key}
  </section>
  {:else}
    {#snippet widgetList()}
      <div class="widget-list">{#each catalog as item}<button class:dragging={dragType===item.type} draggable={!compact.current} onclick={()=>{if(ignoreShelfClick){ignoreShelfClick=false;return;}add(item.type);}} ondragstart={event=>{ignoreShelfClick=true;dragType=item.type;event.dataTransfer?.setData('text/plain',item.type);if(event.dataTransfer)event.dataTransfer.effectAllowed='copy';}} ondragend={()=>{dragType='';setTimeout(()=>{ignoreShelfClick=false;},0);}}><span class="widget-icon" class:clock={item.type==='clock'} class:photos={item.type==='photos'} class:note={item.type==='note'} class:countdown={item.type==='countdown'} class:weather={item.type==='weather'} class:events={item.type==='events'} class:calendar={item.type==='calendar'} class:commute={item.type==='commute'}><Icon name={item.type} size={21} /></span><span class="widget-copy"><span>{item.title}</span><small>{item.description}</small></span><span class="add-symbol"><Icon name="plus" size={15} /></span></button>{/each}</div>
    {/snippet}
    {#snippet settingsPanel()}
      <aside class="inspector" aria-label={inspectorTitle}>
        {#if !compact.current}
          <div class="inspector-heading">
            <h2>{inspectorTitle}</h2>
            {#if !activeBoard?.face&&selected&&inspector==='widget'}<span>{selected.type==='commute'?'Drive time':selected.type}</span>{/if}
          </div>
        {/if}
        {#if calendarNotice&&(activeBoard?.face==='calendar'||selected?.type==='calendar')}
          <p class="notice" role="status">{calendarNotice}</p>
        {/if}
        {#if eink && inspector==='theme'}
          <p class="muted">E-ink surfaces keep their own widgets. The panel size above is what the display renders.</p>
        {:else if activeBoard?.face}
          <h3>{activeBoard.name}</h3>
          {#if layout.preferences}
            <PhotoSelection bind:settings={layout.preferences.photos} {layout} {photos} {urls} refresh={loadPhotos}/>
          {/if}
          {#if activeBoard.preset}{#key activeBoard.id}<PresetSettingsPanel bind:settings={activeBoard.preset} view={editingView} onconnect={connectCalendar} {saveBeforeConnect}/>{/key}{/if}
          {#if layout.preferences}<SharedSettings bind:preferences={layout.preferences}/>{/if}
        {:else if inspector==='theme'}
          {#if layout.preferences}<SharedSettings bind:preferences={layout.preferences} background={false}/>{/if}
          <p class="muted">One device-widget design, shared by editor, preview and display.</p>
          <div class="color-fields">{#each [['background','Background'],['surface','Widget background'],['foreground','Text'],['accent','Accent']] as [key,label]}<label>{label}<input type="color" aria-label={label} bind:value={layout.theme[key as 'background'|'surface'|'foreground'|'accent']} /></label>{/each}</div><label>Corners<select aria-label="Corners" value={layout.theme.radius===0?'square':'rounded'} onchange={e=>layout.theme.radius=e.currentTarget.value==='square'?0:24}><option value="rounded">Rounded</option><option value="square">Square</option></select></label><label>Spacing<select bind:value={layout.theme.gap}>{#each [0,8,16,24,32] as value}<option {value}>{value} px</option>{/each}</select></label><button onclick={()=>{layout.theme={...initialLayout().theme,holiday:layout.theme.holiday,effects:layout.theme.effects,presentation:layout.theme.presentation,horizonView:layout.theme.horizonView};}}>Reset dashboard style</button>
        {:else if selected}
          {#if selected.type === 'photos'}
            {#key selected.id}
              <PhotoSelection bind:settings={selected.settings} {layout} widget={selected} {photos} {urls} refresh={loadPhotos}/>
            {/key}
          {/if}
          {#if selected.type==='calendar'}{#key selected.id}<CalendarSettings bind:settings={selected.settings} onconnect={connectCalendar} {saveBeforeConnect}/>{/key}{/if}
          <label>Title<input maxlength="100" bind:value={selected.settings.title} /></label><fieldset><legend>Position & size</legend><div class="dimensions">{#each [['x','Column',12],['y','Row',8],['w','Width',12],['h','Height',8]] as [key,label,max]}<label>{label}<input type="number" min="1" {max} value={selected[key as 'x'|'y'|'w'|'h']+(key==='x'||key==='y'?1:0)} onchange={e=>resize(key as 'x'|'y'|'w'|'h',e)} /></label>{/each}</div></fieldset>
          {#if selected.type==='clock'}<ClockSettings bind:settings={layout.preferences!.clock!}/>
          {:else if selected.type==='note'}<label>Event date (optional)<input type="date" bind:value={selected.settings.date}/></label><label>Message<textarea rows="7" maxlength="4000" bind:value={selected.settings.text}></textarea></label>
          {:else if selected.type==='weather'}{#key selected.id}<WeatherSettings bind:settings={layout.preferences!.weather}/>{/key}
          {:else if selected.type==='commute'}{#key selected.id}<CommuteSettings bind:settings={layout.preferences!.commute!} clock={surfaceClock(layout)}/>{/key}
          {:else if selected.type==='countdown'}<label>Count down to<input type="date" bind:value={selected.settings.target} /></label>
          {:else if selected.type==='events'}<fieldset><legend>Dates · {selected.settings.events?.length || 0} of 8</legend>{#each selected.settings.events || [] as event, index (index)}<label>Date<input type="date" bind:value={event.date} /></label><label>Title<input maxlength="80" bind:value={event.title} /></label><button type="button" onclick={()=>{selected.settings.events=(selected.settings.events||[]).filter((_,item)=>item!==index);}}>Remove event</button>{/each}<button type="button" onclick={()=>{const events=selected.settings.events||[]; if(events.length>=8)return; selected.settings.events=[...events,{date:new Date(Date.now()+86400000).toISOString().slice(0,10),title:''}];}}>Add event</button></fieldset>
          {:else if selected.type==='photos'}<label>Seasonal photo treatment<select aria-label="Seasonal photo treatment" value={selected.settings.photoTreatment || ''} onchange={e=>{selected.settings.photoTreatment=e.currentTarget.value as NonNullable<typeof selected.settings.photoTreatment> || undefined;}}><option value="">Follow holiday</option><option value="frame">Haunted picture frame</option><option value="filmstrip">Horror filmstrip</option><option value="window">House-window photograph</option><option value="mantel">Christmas mantel frame</option><option value="wrapped">Wrapped photograph</option><option value="tree">Photos on the tree</option></select></label><label>Photo presentation<select aria-label="Photo presentation" value={selected.settings.photoStyle || 'full-bleed'} onchange={e=>{selected.settings.photoStyle=e.currentTarget.value as 'full-bleed'|'polaroid';}}><option value="full-bleed">Full bleed</option><option value="polaroid">Polaroid</option></select></label><label>Change photo every<select bind:value={selected.settings.interval}>{#each [5,10,15,30,60,300] as value}<option {value}>{value<60?`${value} seconds`:`${value/60} minute${value===60?'':'s'}`}</option>{/each}</select></label><label>Image fit<select bind:value={selected.settings.fit}><option value="cover">Fill & crop</option><option value="contain">Fit whole photo</option></select></label><label class="checkbox"><input type="checkbox" bind:checked={selected.settings.shuffle} /> Shuffle photos</label>
            <label class="checkbox"><input type="checkbox" checked={selected.settings.holidayArtwork !== false} onchange={e=>{selected.settings.holidayArtwork=e.currentTarget.checked;}} /> Seasonal photo surround</label>
          {/if}<button class="danger remove-widget" onclick={removeSelected}><Icon name="trash" size={15} />Remove widget</button>
        {:else}<div class="inspector-empty"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="m5 3 14 9-7 1-3 7z"/></svg><h3>Select a widget</h3><p>Select a widget on the canvas to change its content, size and position.</p><button onclick={()=>void navigate({inspector:'theme'})}>Customize surface style</button></div>{/if}
        {#if !eink}<SeasonalSettings bind:theme={layout.theme}/>{/if}
      </aside>
    {/snippet}
    <div class="workspace">
      {#if !compact.current}
        <aside class="widget-library">
          <h2>{eink?'E-ink widgets':'Widgets'}</h2>
          <p class="muted">Click to add or drag to the preview.</p>
          {@render widgetList()}
          <div class="library-bottom">
            <Icon name="pointer" size={22} />
            <strong>Arrange your screen</strong>
            <p>Drag widgets to move them. Resize with an edge or corner, or enter the dimensions in Widget settings.</p>
          </div>
        </aside>
      {/if}
      <main class="canvas-workspace">
        <div class="canvas-heading">
          <div>
            <label class="sr-only" for="surface-title">Surface name</label>
            <input id="surface-title" class="title-input" maxlength="100" bind:value={title} />
          </div>
          <button class="quiet" class:pressed={!compact.current&&inspector==='theme'&&!activeBoard?.face} onclick={openStyle}>
            <Icon name="style" size={16} />{activeBoard?.face?'View settings':'Surface style'}
          </button>
        </div>
        {#if !eink}
          <div class="layout-bar">
            {#if compact.current}
              <select aria-label="Screen to edit" value={activeBoard?.id} onchange={event=>selectBoard(event.currentTarget.value)}>
                {#each boardList as board (board.id)}<option value={board.id}>{board.name}</option>{/each}
              </select>
            {:else}
              <div class="layout-list" role="group" aria-label="Custom layouts">
                {#each boardList as board (board.id)}
                  <button type="button" class:chosen={board.id===activeBoard?.id} aria-pressed={board.id===activeBoard?.id} onclick={()=>selectBoard(board.id)}>{board.name}</button>
                {/each}
              </div>
            {/if}
            <div class="add-layout"><button type="button" bind:this={addMenuButton} aria-haspopup="menu" aria-expanded={addMenu} aria-controls="add-layout-menu" onclick={toggleAddMenu}><Icon name="plus" size={14}/> Add layout</button>{#if addMenu}<div id="add-layout-menu" role="menu" aria-label="Add layout">
                  <button type="button" role="menuitem" onclick={()=>chooseLayout('blank')}>Blank</button>
                  <button type="button" role="menuitem" onclick={()=>chooseLayout('everyday')}>Photo clock</button>
                  <button type="button" role="menuitem" onclick={()=>chooseLayout('forecast')}>Forecast</button>
                  <button type="button" role="menuitem" onclick={()=>chooseLayout('calendar')}>Calendar</button></div>{/if}</div>
          </div>
        {/if}
        {#if eink}<div class="eink-fit" bind:clientWidth={einkWidth} style:height="{Math.ceil(panel.height * einkScale)}px"><div class="eink-scale" style:width="{panel.width}px" style:height="{panel.height}px" style:transform="scale({einkScale})"><EinkStage {layout} mode="editor" embedded width={panel.width} height={panel.height} label="E-ink preview" selected={selectedId} oninspect={inspectWidget} showHandles={!compact.current||resizing} onselect={id=>{void navigate({widget:id,inspector:'widget'});}} onmessage={text=>message=text} /></div></div>
        {:else if activeBoard?.face}
          <Horizon layout={layoutForFace(layout,activeBoard)} {urls} mode="editor" preview forcedView={activeBoard.face} onposition={(view,region,position)=>{const preset=activeBoard?.preset;if(preset){preset.positions??={};preset.positions[region]=position;} const widget=activeBoard?.widgets.find(item=>region==='driveTime'?item.type==='commute':region==='nextEvent'?item.type==='clock':item.type===region); if(widget){if(region==='nextEvent')widget.settings.nextOverlay=position; else widget.overlay=position;}}}/>
        {:else}
          <Canvas bind:layout oninspect={inspectWidget} showHandles={!compact.current||resizing} widgets={editingWidgets()} bind:selected={()=>selectedId,value=>{void navigate({widget:value,inspector:'widget'});}} {urls} onmessage={m=>message=m} {dragType} ondrop={(type,x,y)=>add(type,{x,y})} />
        {/if}
        {#if compact.current || activeBoard?.face}
          <div class="preview-tools">
            {#if compact.current}
              <button type="button" onclick={()=>sheet='widgets'}><Icon name="plus" size={16}/>Add widget</button>
              {#if !activeBoard?.face && selected}
                <button type="button" onclick={()=>void selectWidget(selectedId)}>Edit widget</button>
                <button type="button" class:pressed={resizing} aria-pressed={resizing} onclick={()=>resizing=!resizing}>{resizing?'Done resizing':'Resize'}</button>
              {/if}
            {/if}
            {#if activeBoard?.face}
              <button type="button" onclick={editOnGrid}>Edit widgets on the grid</button>
            {/if}
          </div>
        {/if}
        <div class="canvas-footer">
          <span>{eink ? `${panel.width} × ${panel.height} e-ink panel` : activeBoard?.face ? `${activeBoard.name} · photo preset` : `${activeBoard?.name || 'Dashboard'} · 12 × 8 grid`}</span>
          {#if surfaceId&&!dirty}<a href={`/preview?surface=${encodeURIComponent(surfaceId)}`} target="_blank" rel="noreferrer">Open full-screen preview</a>{:else}<span>Save draft for full-screen preview</span>{/if}
        </div>
        {#if activeBoard&&layout.schedule&&!eink}
          {#key activeBoard.id}
            <LayoutSchedule board={activeBoard} bind:schedule={layout.schedule} {published} onedit={()=>void navigate({tab:'schedule'})}/>
          {/key}
        {/if}
        <div class="layout-controls">
          {#if !eink&&activeBoard}<div class="layout-actions"><label>Layout name<input aria-label="Layout name" maxlength="40" value={activeBoard.name} oninput={event=>renameLayout(event.currentTarget.value)} /></label><button type="button" class="quiet" onclick={copyBoard}>Copy screen</button><button type="button" class="quiet" onclick={deleteLayout} disabled={boardList.length<2}>Delete</button></div>{/if}
          <div class="preset-picker"><label>Surface type<select aria-label="Surface type" value={eink?'eink':'normal'} onchange={setKind}><option value="normal">Color display</option><option value="eink">E-ink panel</option></select></label>{#if eink}<label>Panel size<select aria-label="E-ink panel size" value="{panel.width}x{panel.height}" onchange={setPanel}>{#each einkSizes as size}<option value="{size.width}x{size.height}">{size.width} × {size.height}</option>{/each}</select></label>{/if}</div>
        </div>
      </main>
      {#if !compact.current}
        {@render settingsPanel()}
      {:else if sheet==='widgets'}
        <EditorSheet title="Add widget" onclose={()=>sheet=null}>{@render widgetList()}</EditorSheet>
      {:else if sheet==='settings'}
        <EditorSheet title={inspectorTitle} onclose={()=>sheet=null}>{@render settingsPanel()}</EditorSheet>
      {/if}
    </div>
  {/if}
</div>
{/if}

<style>
  .eink-fit { width:100%; overflow:hidden; background:#d7d2c8; }
  .eink-scale { transform-origin:top left; }
  .layout-bar { display:flex;align-items:start;gap:10px;margin-bottom:16px; }
  .layout-list { display:flex;flex-wrap:wrap;gap:6px;min-width:0; }
  .layout-list button { min-width:0;max-width:100%;overflow-wrap:anywhere;background:var(--panel);color:var(--muted);font-weight:550; }
  .layout-list button.chosen { background:var(--accent);border-color:var(--accent);color:#fff;font-weight:650; }
  .add-layout { position:relative;flex:none;margin-left:auto; }
  .add-layout > button { background:transparent;border-style:dashed;border-color:var(--accent);color:#066f75;font-weight:650; }
  .add-layout > button:hover { background:var(--accent-soft); }
  #add-layout-menu { position:absolute;top:calc(100% + 6px);right:0;z-index:6;min-width:196px;padding:6px;background:var(--panel);border:1px solid var(--line);border-radius:8px;box-shadow:0 10px 28px #1737461f;display:grid; }
  #add-layout-menu button { justify-content:flex-start;width:100%;border:0;background:transparent;border-radius:6px;min-height:44px; }
  #add-layout-menu button:hover, #add-layout-menu button:focus-visible { background:var(--accent-soft);color:#066f75; }
  .layout-controls { display:flex;align-items:end;gap:16px 24px;justify-content:space-between;flex-wrap:wrap;margin-top:22px; }
  .layout-actions,.preset-picker { display:flex;align-items:end;gap:8px;flex-wrap:wrap;min-width:0; }
  .layout-controls label { display:grid;gap:6px;font-size:13px;min-width:0; }
  .layout-actions input { width:min(200px,100%);min-width:0; }
  .layout-actions button { padding-inline:8px; }
  .preview-tools { display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin-top:16px; }
  .widget-list button.dragging { border-color:var(--accent); background:var(--accent-soft); }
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
  .save-state { display:flex; align-items:center; gap:7px; font-size:12px; color:var(--muted); white-space:nowrap; }
  .save-state::before { content:''; width:6px; height:6px; flex:none; border-radius:50%; background:#8b9f9c; }
  .save-state.unsaved::before { background:#b48034; }
  .save-state.published::before { background:var(--accent); }
  .tabs { min-height:55px; display:flex; justify-content:space-between; align-items:center; padding:0 28px; background:var(--panel); border-bottom:1px solid var(--line); }
  .tabs > div { display:flex; height:55px; gap:6px;max-width:100%; }
  .tabs button { flex:none;position:relative; padding:0 16px; border:0; background:none; border-radius:0; color:var(--muted); gap:8px; }
  .tabs button::after { content:''; position:absolute; left:16px; right:16px; bottom:0; height:2px; background:transparent; }
  .tabs button:hover { color:var(--ink); background:var(--field); }
  .tabs button.active { color:#066f75;font-weight:650;background:var(--accent-soft); }
  .tabs button.active::after { background:var(--accent); }
  .tabs > span { font-size:11px; color:var(--muted); }
  .banner { margin:0; padding:10px 24px; background:#e5f2ef; display:flex; justify-content:space-between; gap:16px; align-items:center; font-size:13px; }
  .banner.error { background:#fff0eb; }
  .banner button { flex:none;white-space:nowrap; }
  .banner-actions { display:flex;flex:none;align-items:center;gap:8px;flex-wrap:wrap;max-width:100%; }
  .banner:has(.banner-actions button + button) { flex-wrap:wrap;gap:8px; }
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
  .widget-icon.calendar { background:var(--accent-soft);color:#066f75; }
  .widget-icon.weather { background:var(--countdown-tint); color:var(--countdown-ink); }
  .widget-icon.countdown, .widget-icon.events, .widget-icon.commute { background:var(--countdown-tint); color:var(--countdown-ink); }
  .widget-copy { min-width:0; padding-right:8px; }
  .widget-copy > span { display:block; font-size:12px; font-weight:600; margin-bottom:5px; line-height:1.4; }
  .widget-list small { display:block; color:var(--muted); font-size:11px; line-height:1.6; font-weight:400; }
  .add-symbol { position:absolute; top:12px; right:6px; color:var(--muted); }
  .library-bottom { margin-top:auto; padding:30px 6px 0; }
  .library-bottom > :global(svg) { display:block; margin-bottom:12px; color:var(--accent); }
  .library-bottom strong { font-size:12px; font-weight:600; }
  .library-bottom p { font-size:11px; line-height:1.8; color:var(--muted); }
  .canvas-workspace { padding:24px clamp(20px,2.5vw,46px); min-width:0; background:var(--workspace); }
  .canvas-heading { display:flex; justify-content:space-between; align-items:center; gap:20px; margin-bottom:16px; }
  .title-input { background:transparent; padding:0 0 2px; font-size:28px; line-height:1.3; letter-spacing:-.035em; border:1px solid transparent; border-radius:0; max-width:100%; width:100%; font-weight:650; min-height:38px; }
  .title-input:hover { background:transparent; border-color:transparent; border-bottom-color:#a1bab5; }
  .title-input:focus { background:transparent; }
  .canvas-heading > div { min-width:0; flex:1; }
  .canvas-heading button { white-space:nowrap; background:var(--panel); border-color:var(--control-line); box-shadow:0 1px 2px #17374605; font-size:12px; }
  .canvas-heading button:hover,.canvas-heading button.pressed { background:var(--accent-soft); border-color:#91b3b0; color:var(--accent); }
  .canvas-footer { display:flex; justify-content:space-between; gap:12px; margin-top:14px; color:var(--muted); font-size:12px;line-height:1.5;overflow-wrap:anywhere; }
  .inspector h3 { overflow-wrap:anywhere; }
  .inspector :global(.seasonal-settings) { margin-top:28px;border-top:1px solid var(--line);border-bottom:0;padding-top:18px; }
  .inspector { min-width:0;padding:24px 22px; background:var(--panel); border-left:1px solid var(--line); }
  .inspector-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; padding-bottom:16px; border-bottom:1px solid var(--line); margin-bottom:16px; }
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
    .workspace { grid-template-columns:180px minmax(0,1fr) 264px; }
    .topbar { flex-wrap:wrap;gap:10px;padding:12px 20px; }
    .surface-picker { padding-left:12px; }
    .surface-picker select { min-width:120px;max-width:160px; }
    .topbar button { padding-inline:10px; }
    .canvas-workspace { padding:20px 18px; }
    .title-input { font-size:24px; }
    .widget-library { padding:24px 10px; }
    .widget-list button { padding-inline:8px;gap:8px; }
    .widget-icon { width:28px;height:34px; }
    .widget-copy { padding-right:7px; }
    .widget-copy > span,.widget-list small { font-size:11px; }
    .inspector { padding:24px 16px; }
    .tabs > span { display:none; }
    .canvas-footer { flex-wrap:wrap; }
  }
  @media(max-width:980px) {
    .brand-wordmark { display:none; }
    .surface-picker { padding-left:0;border:0; }
    .topbar { gap:8px; }
    .top-actions button { font-size:12px; }
  }
  @media(max-width:850px) {
    .workspace { display:block;min-height:0; }
    .inspector { border:0;padding:0; }
    .canvas-workspace { padding:18px 20px 28px; }
    .canvas-heading { gap:10px;margin-bottom:10px; }
    .layout-bar select { flex:1;min-width:0; }
    .layout-bar { margin-bottom:14px;align-items:stretch; }
    .widget-list { margin:0;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px; }
    .widget-list button { padding:12px 18px 12px 10px;min-height:60px; }
    .widget-copy { padding:0; }
    .widget-copy > span { margin:0;font-size:13px;overflow-wrap:anywhere; }
    .widget-list small { display:none; }
    .add-symbol { top:50%;transform:translateY(-50%);right:6px; }
    .topbar { display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px 12px;padding:10px 18px; }
    .brand-wordmark { display:block; }
    .brand-mark { width:32px;height:36px; }
    .surface-picker { justify-self:end;max-width:100%;min-width:0;gap:4px; }
    .surface-picker select { min-width:0;max-width:240px;width:100%; }
    .save-state { grid-row:2;grid-column:1 / 3; }
    .top-actions { grid-row:2;grid-column:2 / -1;justify-self:end; }
    .signout { grid-column:3;grid-row:1;margin:0; }
    .topbar button,.layout-bar button,.preview-tools button,.layout-actions button,.canvas-heading button { min-height:44px; }
    .tabs { padding:0 12px;min-height:52px; }
    .tabs > div { width:100%;gap:0;justify-content:space-between; }
    .tabs button { gap:5px;padding-inline:8px; }
    .canvas-footer { margin-top:12px;gap:6px 14px; }
    .canvas-footer span { overflow-wrap:anywhere; }
    .layout-controls,.layout-actions label { flex:1; }
    .layout-controls { gap:14px 20px; }
    .layout-actions input { width:100%; }
    .layout-actions,.preset-picker { max-width:100%; }
    .canvas-workspace :is(input,select):not(.title-input),.inspector :global(input:not([type=checkbox]):not([type=color])),.inspector :global(select),.inspector :global(textarea) { font-size:16px;min-height:44px; }
  }
  @media(max-width:600px) {
    .topbar { padding:8px 14px;gap:6px 10px; }
    .brand-wordmark { display:none; }
    .surface-picker { justify-self:stretch; }
    .surface-picker select { max-width:none;font-size:14px; }
    .top-actions { gap:6px; }
    .topbar button { padding:8px;gap:5px; }
    .signout { font-size:12px; }
    .tabs { padding:0 6px; }
    .tabs > div { height:58px; }
    .tabs button { flex:1 0 auto;flex-direction:column;font-size:12px;padding:5px 3px;gap:4px; }
    .tabs button::after { left:4px;right:4px; }
    .save-state { max-width:calc(100vw - 258px);white-space:normal;line-height:1.4;gap:5px; }
    .canvas-workspace { padding:14px 14px 28px; }
    .title-input { font-size:22px; }
    .canvas-heading button,.add-layout > button,.preview-tools button { padding-inline:10px;font-size:12px;gap:6px; }
    .preview-tools { margin-top:12px; }
    .preview-tools button { flex:auto; }
    .preview-tools button.pressed { border-color:var(--accent);color:#066f75; }
    .layout-controls { align-items:stretch;flex-direction:column; }
    .layout-actions label { min-width:115px; }
    .preset-picker label { flex:1; }
    .preset-picker select { width:100%; }
    .settings-page { padding:24px 16px; }
    .settings-page h1 { font-size:26px; }
    .banner { padding:10px 16px;overflow-wrap:anywhere; }
    .device-row { align-items:start;flex-direction:column; }
  }
  @media(max-width:410px) {
    .top-actions :global(svg) { display:none; }
    .save-state { max-width:calc(100vw - 224px); }
    .widget-list { grid-template-columns:1fr; }
    .widget-list button { min-height:52px;padding:8px 12px; }
    .widget-icon { height:30px; }
  }
  @media(max-width:360px) {
    .tabs button { font-size:11px;padding-inline:2px; }
    .top-actions button,.layout-actions button { padding-inline:6px;font-size:12px; }
    .topbar { padding-inline:10px;gap:5px; }
    .layout-actions { gap:4px; }
    .preview-tools { gap:5px; }
    .preview-tools button { padding-inline:6px; }
    .preview-tools :global(svg) { display:none; }
  }
</style>
