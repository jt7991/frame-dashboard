routerAdd('GET','/api/frame/household',(e)=>{
  const ownerId=require(__hooks+'/lib/household.js').owner(e.app,e.auth);
  const owner=e.app.findRecordById('users',ownerId),members=[];
  if(owner.getString('householdMember')) {
    const member=e.app.findRecordById('users',owner.getString('householdMember'));
    members.push({id:member.id,email:member.getString('email')});
  }
  const pending=e.app.findRecordsByFilter('household_invites','owner = {:owner} && expiresAt > {:now}','',1,0,{owner:ownerId,now:Date.now()});
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,{owner:ownerId,isOwner:ownerId===e.auth.id,members,expiresAt:pending.length?pending[0].getFloat('expiresAt'):0});
},$apis.requireAuth('users'));

routerAdd('POST','/api/frame/household/invites',(e)=>{
  const lib=require(__hooks+'/lib/household.js');
  lib.requireOwner(e.app,e.auth);
  lib.rate(e,'create:'+e.auth.id,6,3600000);
  const token=$security.randomString(64),expiresAt=Date.now()+24*60*60*1000;
  e.app.runInTransaction(app=>{
    const owner=lib.requireOwner(app,e.auth);
    if(owner.getString('householdMember'))throw new BadRequestError('Revoke the current member before inviting someone else.');
    for(const previous of app.findRecordsByFilter('household_invites','owner = {:owner}','',1,0,{owner:owner.id}))app.delete(previous);
    const invite=new Record(app.findCollectionByNameOrId('household_invites'));
    invite.set('owner',owner.id);invite.set('tokenHash',$security.sha256(token));invite.set('expiresAt',expiresAt);app.save(invite);
  });
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(201,{token,expiresAt});
},$apis.requireAuth('users'),$apis.bodyLimit(1024));

routerAdd('POST','/api/frame/household/accept',(e)=>{
  const lib=require(__hooks+'/lib/household.js');
  lib.rate(e,'accept:'+e.realIP(),10,60000);
  const body=e.requestInfo().body||{};
  if(typeof body.token!=='string'||!/^[a-zA-Z0-9]{64}$/.test(body.token))throw new BadRequestError('This invite is invalid or expired. Ask the owner for a new link.');
  let member;
  e.app.runInTransaction(app=>{
    const rows=app.findRecordsByFilter('household_invites','tokenHash = {:hash} && expiresAt > {:now}','',1,0,{hash:$security.sha256(body.token),now:Date.now()});
    if(!rows.length)throw new BadRequestError('This invite is invalid or expired. Ask the owner for a new link.');
    const invite=rows[0],owner=app.findRecordById('users',invite.getString('owner'));
    if(owner.getString('householdMember'))throw new BadRequestError('This household already has a member.');
    member=new Record(app.findCollectionByNameOrId('users'));
    member.set('email',body.email);member.set('password',body.password);member.set('passwordConfirm',body.passwordConfirm);
    app.save(member); // Collection validation applies; an existing email cannot be claimed.
    owner.set('householdMember',member.id);app.save(owner);
    app.delete(invite); // Consume in the same transaction as account creation.
  });
  e.response.header().set('Cache-Control','private, no-store');
  return $apis.recordAuthResponse(e,member,'password');
},$apis.bodyLimit(4096));

routerAdd('DELETE','/api/frame/household/member',(e)=>{
  e.app.runInTransaction(app=>{
    const owner=require(__hooks+'/lib/household.js').requireOwner(app,e.auth);
    owner.set('householdMember','');app.save(owner);
    // Also cancel a pending invite, including one open in another browser.
    for(const invite of app.findRecordsByFilter('household_invites','owner = {:owner}','',1,0,{owner:owner.id}))app.delete(invite);
    // A revoked editor must not complete an OAuth exchange started earlier.
    require(__hooks+'/lib/calendar.js').clearPending(app,owner.id);
  });
  return e.noContent(204);
},$apis.requireAuth('users'));
