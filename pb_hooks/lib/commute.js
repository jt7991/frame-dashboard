// Only user-entered route settings persist. Google route responses are never cached.
const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const REFRESH_MS = 600000;
function address(value) { return typeof value === 'string' && value.trim().length > 0 && value.length <= 300 && !/[\u0000-\u001f]/.test(value); }
function configured(settings) { return Boolean(settings && address(settings.origin) && address(settings.destination) && (settings.avoidTolls===undefined || typeof settings.avoidTolls==='boolean')); }
function requestBody(settings) {
  if (!configured(settings)) throw new Error('Enter a complete starting address and destination.');
  return { origin: { address: settings.origin.trim() }, destination: { address: settings.destination.trim() }, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE_OPTIMAL', computeAlternativeRoutes: false, routeModifiers:{avoidTolls:settings.avoidTolls===true} };
}
function normalize(raw) {
  const route = raw?.routes?.[0];
  if (!route) throw new Error('No driving route was found. Check both addresses.');
  const duration = typeof route.duration === 'string' && /^(\d+(?:\.\d+)?)s$/.exec(route.duration);
  const seconds = duration ? Number(duration[1]) : NaN;
  if (!Number.isFinite(seconds) || seconds < 0 || !Number.isFinite(route.distanceMeters) || route.distanceMeters < 0) throw new Error('The route service returned an incomplete estimate. Try again later.');
  return { seconds, distanceMeters: route.distanceMeters };
}
function estimate(settings, apiKey) {
  const body = JSON.stringify(requestBody(settings));
  let response;
  try { response = $http.send({ url: ENDPOINT, method: 'POST', timeout: 10,
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters' },
    body }); }
  catch { throw new Error('Drive time is unavailable. Try again later.'); }
  // Never pass provider response text (or credentials) through to clients or logs.
  if ([401,403].includes(response.statusCode)) throw new Error('Google Routes access was denied. Check the server API key, API restrictions and billing.');
  if (response.statusCode === 429) throw new Error('Google Routes quota was reached. Check the project quota or try again later.');
  if (response.statusCode === 400) throw new Error('Google could not route these addresses. Check both addresses and try again.');
  if (response.statusCode !== 200) throw new Error('Drive time is unavailable. Try again later.');
  return { ...normalize(response.json), fetchedAt: Date.now() };
}
function publishedSettings(layout, widgetId) {
  const widget = layout.widgets?.find(widget => widget.id === widgetId && widget.type === 'commute');
  if (!widget) throw new Error('No published drive-time widget is available.');
  return layout.preferences?.commute || widget.settings;
}
function photoSettings(layout) {
  if (!['everyday','forecast'].some(view=>layout.presets?.[view]?.showDriveTime===true)) throw new Error('Drive time is not enabled on a photo screen.');
  return layout.preferences?.commute || layout.widgets?.find(widget=>widget.type==='commute')?.settings || {title:'Drive time',origin:'',destination:''};
}
module.exports = { ENDPOINT, REFRESH_MS, address, configured, requestBody, normalize, estimate, publishedSettings, photoSettings };
