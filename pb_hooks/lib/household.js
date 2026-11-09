// Resolve membership from the live owner record, never a client-supplied owner
// or a cached auth payload. Existing records keep their original owner IDs.
function owner(app, auth) {
  if (auth.collection().name !== 'users') throw new ForbiddenError();
  const rows = app.findRecordsByFilter('users', 'householdMember = {:id}', '', 1, 0, {id:auth.id});
  return rows.length ? rows[0].id : auth.id;
}

function requireOwner(app, auth) {
  if (owner(app, auth) !== auth.id) throw new ForbiddenError('Only the household owner can manage members.');
  return app.findRecordById('users', auth.id);
}

function rate(e, key, limit, duration) {
  // Commit separately from acceptance so invalid requests count too. Database
  // transactions serialize parallel attempts and limits survive server restarts.
  const hash=$security.sha256(key),now=Date.now();
  e.app.runInTransaction(app=>{
    for(const expired of app.findRecordsByFilter('household_limits','until <= {:now}','',100,0,{now}))app.delete(expired);
    const rows=app.findRecordsByFilter('household_limits','key = {:key}','',1,0,{key:hash});
    const record=rows[0]||new Record(app.findCollectionByNameOrId('household_limits'));
    if(record.isNew()||record.getFloat('until')<=now){record.set('key',hash);record.set('until',now+duration);record.set('count',0);}
    if(record.getInt('count')>=limit)throw new ApiError(429,'Too many attempts. Please try again later.');
    record.set('count',record.getInt('count')+1);app.save(record);
  });
}

function authorizeOAuth(app, pending) {
  const initiator=pending.getString('initiator');
  // Existing pending authorizations belong to the original owner.
  if(initiator&&owner(app,app.findRecordById('users',initiator))!==pending.getString('owner'))throw new ForbiddenError('Household access was revoked.');
}

module.exports = {owner, requireOwner, rate, authorizeOAuth};
