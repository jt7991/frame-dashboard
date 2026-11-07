routerAdd('GET', '/api/frame/commute-status', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  return e.json(200, { configured: Boolean($os.getenv('GOOGLE_MAPS_ROUTES_API_KEY')) });
}, $apis.requireAuth('users'));

routerAdd('POST', '/api/frame/commute-preview', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  const commute = require(__hooks + '/lib/commute.js');
  const settings = e.requestInfo().body;
  if (!commute.configured(settings)) throw new BadRequestError('Enter a complete starting address and destination.');
  const apiKey = $os.getenv('GOOGLE_MAPS_ROUTES_API_KEY');
  if (!apiKey) throw new ApiError(503, 'Drive time needs a Google Routes API key on the server.');
  const rateKey = 'commute-preview:' + e.auth.id;
  if (Date.now() - ($app.store().get(rateKey) || 0) < 10000) throw new ApiError(429, 'Wait 10 seconds before checking another route.');
  $app.store().set(rateKey, Date.now());
  try { require(__hooks + '/lib/route-budget.js').reserve(e.app); }
  catch { throw new ApiError(429, 'Drive-time request budget reached or unavailable. Checks paused; no Google request sent.'); }
  try { return e.json(200, commute.estimate(settings, apiKey)); }
  catch (error) { throw new ApiError(503, error.message); }
}, $apis.requireAuth('users'));

routerAdd('GET', '/api/frame/commute/{widget}', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  const commute = require(__hooks + '/lib/commute.js');
  const publication = e.app.findFirstRecordByFilter('publications', 'dashboard = {:dashboard}', { dashboard: e.auth.getString('dashboard') });
  let settings;
  try { settings = commute.publishedSettings(JSON.parse(publication.getString('layout')), e.request.pathValue('widget')); }
  catch { throw new NotFoundError('No published drive-time widget is available.'); }
  if (!commute.configured(settings)) throw new BadRequestError('Set the route addresses in the editor, then publish.');
  const apiKey = $os.getenv('GOOGLE_MAPS_ROUTES_API_KEY');
  if (!apiKey) throw new ApiError(503, 'Drive time needs a Google Routes API key on the server.');
  // This throttle stores only a timestamp, never Google Maps content. A device
  // can request only its published routes, at most once per route every 10 minutes.
  const rateKey = 'commute-device:' + e.auth.id + ':' + e.request.pathValue('widget');
  if (Date.now() - ($app.store().get(rateKey) || 0) < commute.REFRESH_MS) throw new ApiError(429, 'The next traffic check is available in ten minutes.');
  $app.store().set(rateKey, Date.now());
  try { require(__hooks + '/lib/route-budget.js').reserve(e.app); }
  catch { throw new ApiError(429, 'Drive-time request budget reached or unavailable. Checks paused; no Google request sent.'); }
  try { return e.json(200, commute.estimate(settings, apiKey)); }
  catch (error) { throw new ApiError(503, error.message); }
}, $apis.requireAuth('devices'));

routerAdd('GET', '/api/frame/photo-commute', e => {
  e.response.header().set('Cache-Control', 'private, no-store');
  const commute = require(__hooks + '/lib/commute.js');
  const publication = e.app.findFirstRecordByFilter('publications', 'dashboard = {:dashboard}', { dashboard: e.auth.getString('dashboard') });
  let settings;
  try { settings = commute.photoSettings(JSON.parse(publication.getString('layout'))); }
  catch { throw new NotFoundError('Drive time is not enabled on a published photo screen.'); }
  if (!commute.configured(settings)) throw new BadRequestError('Set the shared route addresses in the editor, then publish.');
  const apiKey = $os.getenv('GOOGLE_MAPS_ROUTES_API_KEY');
  if (!apiKey) throw new ApiError(503, 'Drive time needs a Google Routes API key on the server.');
  const rateKey = 'commute-photo:' + e.auth.id;
  if (Date.now() - ($app.store().get(rateKey) || 0) < commute.REFRESH_MS) throw new ApiError(429, 'The next traffic check is available in ten minutes.');
  $app.store().set(rateKey, Date.now());
  try { require(__hooks + '/lib/route-budget.js').reserve(e.app); }
  catch { throw new ApiError(429, 'Drive-time request budget reached or unavailable. Checks paused; no Google request sent.'); }
  try { return e.json(200, commute.estimate(settings, apiKey)); }
  catch (error) { throw new ApiError(503, error.message); }
}, $apis.requireAuth('devices'));
