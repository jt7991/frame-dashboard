function eventInput(body, now = Date.now()) {
  if (!body || typeof body.eventId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(body.eventId)) throw new Error('Use a unique event ID of 1–100 letters, digits, hyphens or underscores.');
  if (!['ring','person'].includes(body.kind)) throw new Error('Only doorbell rings and person detections are accepted.');
  const occurredAt = typeof body.occurredAt === 'string' ? Date.parse(body.occurredAt) : NaN;
  if (!Number.isFinite(occurredAt) || occurredAt < now - 90000 || occurredAt > now + 15000) throw new Error('The door event is stale or its clock is incorrect.');
  return {eventId:body.eventId,kind:body.kind,occurredAt:new Date(occurredAt).toISOString()};
}

function segmentInput(body) {
  const sequence = Number(body.sequence), duration = Number(body.duration);
  if (body.sequence === '' || body.sequence == null || !Number.isInteger(sequence) || sequence < 0 || sequence > 59) throw new Error('Invalid stream segment sequence.');
  if (!Number.isFinite(duration) || duration < 0.1 || duration > 6) throw new Error('Invalid stream segment duration.');
  return {sequence,duration};
}

module.exports = {eventInput,segmentInput};
