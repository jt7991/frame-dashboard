// Compatible with publications saved before shared preferences existed.
function weatherSettings(layout) {
  if (layout.preferences) return layout.preferences.weather;
  const candidates=[layout.presets?.everyday?.weather,layout.presets?.forecast?.weather,
    layout.widgets.find(w=>w.type==='weather')?.settings];
  return candidates.find(s=>Number.isFinite(s?.latitude)&&Number.isFinite(s?.longitude)&&s?.location)
    || candidates.find(Boolean) || {title:'Weather',unit:'celsius'};
}
module.exports={weatherSettings};
