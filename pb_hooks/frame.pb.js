// One authenticated read for the frame. No password/auth-refresh round trip is
// needed before every poll; the middleware still checks the live device record.
routerAdd('GET','/api/frame/display',(e)=>{
  let snapshot;
  e.app.runInTransaction((app)=>{
    const publication=app.findFirstRecordByFilter('publications','dashboard = {:dashboard} && owner = {:owner}',{
      dashboard:e.auth.getString('dashboard'),owner:e.auth.getString('owner'),
    });
    const selected=new Set(publication.getStringSlice('photos'));
    const photos=selected.size ? app.findRecordsByFilter('photos','publications_via_photos.id ?= {:publication} && owner = {:owner}','id',200,0,{
      publication:publication.id,owner:e.auth.getString('owner'),
    }).filter(photo=>selected.has(photo.id)).map(photo=>({id:photo.id,collectionId:photo.collection().id,collectionName:'photos',image:photo.getString('image')})) : [];
    snapshot={revision:publication.getInt('revision'),layout:JSON.parse(publication.getString('layout')),photos};
  });
  // Renew the existing, verified session in the same response. Protected photo
  // tokens retain their normal short lifetime and publication access rules.
  snapshot.token=e.auth.newAuthToken();
  snapshot.fileToken=snapshot.photos.length ? e.auth.newFileToken() : '';
  e.response.header().set('Cache-Control','private, no-store');
  return e.json(200,snapshot);
},$apis.requireAuth('devices'));

routerAdd('POST', '/api/frame/publish/{id}', (e) => {
  const validate = require(__hooks + '/lib/layout.js').validateLayout;
  const dashboard = e.app.findRecordById('dashboards', e.request.pathValue('id'));
  if (dashboard.getString('owner') !== require(__hooks+'/lib/household.js').owner(e.app,e.auth)) throw new ForbiddenError('This dashboard belongs to another account.');
  let revision = 0;
  e.app.runInTransaction((app) => {
    const current = app.findRecordById('dashboards', dashboard.id);
    const layout = JSON.parse(current.getString('draft'));
    let ids;
    try { ids = validate(layout); } catch (err) { throw new BadRequestError(String(err.message)); }
    if (ids.length > 200) throw new BadRequestError('Choose at most 200 different photos across all slideshows on this surface.');
    for (const id of ids) {
      const photo = app.findRecordById('photos', id);
      if (photo.getString('owner') !== current.getString('owner')) throw new ForbiddenError('A selected photo is not yours.');
    }
    const previous = app.findRecordsByFilter('publications', 'dashboard = {:id}', '', 1, 0, { id: dashboard.id });
    const publication = previous.length ? previous[0] : new Record(app.findCollectionByNameOrId('publications'));
    revision = publication.getInt('revision') + 1;
    publication.set('owner', current.getString('owner'));
    publication.set('dashboard', dashboard.id);
    publication.set('layout', layout);
    publication.set('revision', revision);
    publication.set('photos', ids);
    publication.set('publishedAt', new Date().toISOString());
    app.save(publication);
  });
  return e.json(200, { revision });
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/frame/devices/{dashboard}', (e) => {
  const surfaceIsEink = require(__hooks + '/lib/display-link.js').surfaceIsEink;
  const dashboard = e.app.findRecordById('dashboards', e.request.pathValue('dashboard'));
  if (dashboard.getString('owner') !== require(__hooks+'/lib/household.js').owner(e.app,e.auth)) throw new ForbiddenError();
  let published = '';
  try {
    const rows = e.app.findRecordsByFilter('publications', 'dashboard = {:id}', '', 1, 0, { id: dashboard.id });
    if (rows.length) published = rows[0].getString('layout');
  } catch (err) { published = ''; }
  const eink = surfaceIsEink(dashboard.getString('draft'), published);
  const password = $security.randomString(48);
  const device = new Record(e.app.findCollectionByNameOrId('devices'));
  device.set('email', $security.randomString(24).toLowerCase() + '@devices.invalid');
  device.set('password', password);
  device.set('passwordConfirm', password);
  device.set('owner', dashboard.getString('owner'));
  device.set('dashboard', dashboard.id);
  device.set('label', dashboard.getString('title') + ' display');
  e.app.save(device);
  return e.json(201, { id: device.id, email: device.getString('email'), password, eink });
}, $apis.requireAuth('users'));

onRecordCreateRequest((e) => {
  if (e.record.getString('album')) {
    const album = e.app.findRecordById('albums', e.record.getString('album'));
    if (album.getString('owner') !== e.record.getString('owner')) throw new ForbiddenError('Choose one of your own albums.');
  }
  return e.next();
}, 'photos');

onRecordUpdateRequest((e) => {
  if (e.record.getString('album')) {
    const album = e.app.findRecordById('albums', e.record.getString('album'));
    if (album.getString('owner') !== e.record.getString('owner')) throw new ForbiddenError('Choose one of your own albums.');
  }
  return e.next();
}, 'photos');

onRecordDeleteRequest((e) => {
  const publications = e.app.findRecordsByFilter('publications', 'photos.id ?= {:id}', '', 1, 0, { id: e.record.id });
  if (publications.length) throw new BadRequestError('This photo is published. Remove it from the layout and publish again before deleting.');
  return e.next();
}, 'photos');
