function eventInput(body, now = Date.now()) {
  if (!body || typeof body.eventId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.eventId)) throw new Error('Use a unique event ID of 1–100 letters, digits, hyphens or underscores.');
  if (!['ring','person','manual'].includes(body.kind)) throw new Error('Only rings, person detections and requested live views are accepted.');
  if (body.kind === 'manual' && (typeof body.commandId !== 'string' || !/^[a-zA-Z0-9]{15}$/.test(body.commandId) || body.eventId !== body.commandId)) throw new Error('A manual event must use its command ID as the event ID.');
  const occurredAt = typeof body.occurredAt === 'string' ? Date.parse(body.occurredAt) : NaN;
  if (!Number.isFinite(occurredAt) || occurredAt < now - 90000 || occurredAt > now + 15000) throw new Error('The door event is stale or its clock is incorrect.');
  const input = {eventId:body.eventId,kind:body.kind,occurredAt:new Date(occurredAt).toISOString()};
  if (body.kind === 'manual') input.commandId = body.commandId;
  return input;
}

function segmentInput(body) {
  const sequence = Number(body.sequence), duration = Number(body.duration);
  if (body.sequence === '' || body.sequence == null || !Number.isInteger(sequence) || sequence < 0 || sequence > 59) throw new Error('Invalid stream segment sequence.');
  if (!Number.isFinite(duration) || duration < 0.1 || duration > 6) throw new Error('Invalid stream segment duration.');
  return {sequence,duration};
}

function commandInput(body) {
  if (!body || !['top','bottom'].includes(body.camera)) throw new Error('Choose the top or bottom camera.');
  if (typeof body.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.requestId)) throw new Error('Use a UUID request ID.');
  return {camera:body.camera,requestId:body.requestId.toLowerCase()};
}

function commandResponse(command) {
  return {id:command.id,camera:command.getString('camera'),state:command.getString('state'),expiresAt:command.getString('expiresAt'),event:command.getString('event')};
}

function commandScope(app, auth, dashboardId) {
  if (auth.collection().name === 'devices') return {owner:auth.getString('owner'),dashboard:auth.getString('dashboard'),device:auth.id};
  if (typeof dashboardId !== 'string' || !/^[a-zA-Z0-9]{15}$/.test(dashboardId)) throw new BadRequestError('Choose a dashboard for this live view.');
  const dashboard=app.findRecordById('dashboards',dashboardId);
  if (dashboard.getString('owner') !== require(__hooks+'/lib/household.js').owner(app,auth)) throw new ForbiddenError('This dashboard belongs to another account.');
  return {owner:dashboard.getString('owner'),dashboard:dashboard.id,device:''};
}

function finishCommand(app, command, state) {
  if (!['queued','claimed','streaming'].includes(command.getString('state'))) return;
  command.set('state',state);app.save(command);
  const events=app.findRecordsByFilter('door_events','command = {:id} && state != "ended"','',1,0,{id:command.id});
  for (const event of events) {event.set('state','ended');app.save(event);}
}

function refreshCommand(app, command) {
  const state=command.getString('state');
  if (['queued','claimed'].includes(state) && Date.parse(command.getString('expiresAt')) <= Date.now()) finishCommand(app,command,'failed');
  if (state === 'streaming') {
    const events=app.findRecordsByFilter('door_events','command = {:id} && state != "ended" && expiresAt > {:now}','',1,0,{id:command.id,now:new Date().toISOString().replace('T',' ')});
    if (!events.length) finishCommand(app,command,'ended');
  }
  return command;
}

function canStart(command, bridge) {
  return command.getString('bridge') === bridge.id && bridge.getString('latestCommand') === command.id && command.getString('state') === 'claimed' && Date.parse(command.getString('expiresAt')) > Date.now();
}

module.exports = {eventInput,segmentInput,commandInput,commandResponse,commandScope,finishCommand,refreshCommand,canStart};
