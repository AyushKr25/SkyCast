export const DEFAULT_PLACE = {
  name: 'New Delhi', admin1: 'Delhi', country: 'India', latitude: 28.6139, longitude: 77.209
}

export const valid = Number.isFinite
export const missing = '—'
export const fixed = (n, digits = 0, suffix = '') =>
  valid(n) ? Number(n.toFixed(digits)).toString() + suffix : missing
export const percent = n => fixed(n, 0, '%')

export function units(unit) {
  const metric = unit === 'C'
  return {
    temp: (n, full = false) => valid(n) ? fixed(metric ? n : n * 1.8 + 32, 0, full ? '°' + unit : '°') : missing,
    speed: n => valid(n) ? fixed(metric ? n : n / 1.609344, 0, metric ? ' km/h' : ' mph') : missing,
    distance: n => valid(n) ? fixed(n / (metric ? 1000 : 1609.344), 1, metric ? ' km' : ' mi') : missing,
    precip: n => valid(n) ? fixed(metric ? n : n / 25.4, metric ? 1 : 2, metric ? ' mm' : ' in') : missing,
    elevation: n => valid(n) ? fixed(metric ? n : n / 0.3048, 0, metric ? ' m' : ' ft') : missing
  }
}

export function direction(degrees) {
  const points = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ')
  return valid(degrees) ? points[Math.round(degrees / 22.5) % 16] : missing
}

export function uvLevel(value) {
  if (!valid(value)) return missing
  const uv = Math.round(value * 10) / 10
  return uv < 3 ? 'Low' : uv < 6 ? 'Moderate' : uv < 8 ? 'High' : uv < 11 ? 'Very high' : 'Extreme'
}

const levels = [
  [50, 'Good', 'Little risk from air pollution at this level.'],
  [100, 'Moderate', 'Unusually sensitive people may be affected.'],
  [150, 'Unhealthy for sensitive groups', 'People in sensitive groups may experience health effects.'],
  [200, 'Unhealthy', 'Health effects are possible for everyone, especially sensitive groups.'],
  [300, 'Very unhealthy', 'Health risks are elevated for everyone.'],
  [Infinity, 'Hazardous', 'Everyone is at risk of serious health effects.']
]

export function airLevel(value) {
  if (!valid(value) || value < 0) return { label: 'Unavailable', index: -1, description: 'No US AQI estimate for this hour.' }
  const index = levels.findIndex(([max]) => Math.round(value) <= max)
  const [, label, description] = levels[index]
  return { label, description, index }
}

// WMO interpretation codes. A missing or unfamiliar code never means clear skies.
const conditions = {
  0: ['Clear sky', 'clear'], 1: ['Mainly clear', 'fair'],
  2: ['Partly cloudy', 'partly'], 3: ['Overcast', 'cloud'],
  45: ['Fog', 'fog'], 48: ['Rime fog', 'fog'],
  51: ['Light drizzle', 'drizzle'], 53: ['Drizzle', 'drizzle'], 55: ['Dense drizzle', 'drizzle'],
  56: ['Freezing drizzle', 'sleet'], 57: ['Dense freezing drizzle', 'sleet'],
  61: ['Light rain', 'drizzle'], 63: ['Moderate rain', 'rain'], 65: ['Heavy rain', 'rain'],
  66: ['Freezing rain', 'sleet'], 67: ['Heavy freezing rain', 'sleet'],
  71: ['Light snow', 'snow'], 73: ['Moderate snow', 'snow'], 75: ['Heavy snow', 'snow'],
  77: ['Snow grains', 'snow'], 80: ['Light showers', 'showers'], 81: ['Showers', 'showers'],
  82: ['Heavy showers', 'rain'], 85: ['Snow showers', 'snow'], 86: ['Heavy snow showers', 'snow'],
  95: ['Thunderstorm', 'storm'], 96: ['Thunderstorm with hail', 'storm'],
  99: ['Thunderstorm with heavy hail', 'storm']
}

export function condition(code) {
  const [label, kind] = conditions[code] || ['Conditions unavailable', 'unknown']
  return { label, kind }
}

export function validPlace(place) {
  return typeof place?.name === 'string' && place.name.trim().length > 0 &&
    valid(place.latitude) && Math.abs(place.latitude) <= 90 &&
    valid(place.longitude) && Math.abs(place.longitude) <= 180
}

export function dataURL(place, air = false) {
  const endpoint = air ? 'air-quality-api.open-meteo.com/v1/air-quality' : 'api.open-meteo.com/v1/forecast'
  const fields = air ? {
    current: 'us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide'
  } : {
    current: 'temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,uv_index',
    hourly: 'temperature_2m,weather_code,precipitation_probability,relative_humidity_2m,visibility,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max',
    forecast_days: 7
  }
  const query = new URLSearchParams({
    latitude: place.latitude, longitude: place.longitude, timezone: 'auto', timeformat: 'unixtime', ...fields
  })
  return 'https://' + endpoint + '?' + query
}

export function localTime(timeZone) {
  const format = options => {
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone, ...options })
    return seconds => valid(seconds) ? fmt.format(seconds * 1000).replaceAll('\u202f', ' ') : missing
  }
  return {
    clock: format({ hour: 'numeric', minute: '2-digit' }),
    hour: format({ hour: 'numeric' }),
    date: format({ weekday: 'long', month: 'short', day: 'numeric' }),
    // Open-Meteo anchors daily bins at a fixed offset. Sample midday for
    // weekday labels so an autumn DST transition cannot duplicate a date.
    weekday: format({ weekday: 'short' }),
    day: format({ month: 'short', day: 'numeric' }),
    zone: format({ timeZoneName: 'longOffset', hour: 'numeric' })
  }
}

function rows(data) {
  const entries = Object.entries(data)
  return data.time.map((_, i) => Object.fromEntries(entries.map(([key, values]) => [key, values?.[i]])))
}

export function forecast(data) {
  if (!valid(data?.current?.time) || !Array.isArray(data.hourly?.time) ||
      !data.hourly.time.length || !Array.isArray(data.daily?.time) || !data.daily.time.length ||
      !data.timezone) throw new Error('Incomplete weather response')
  const times = localTime(data.timezone)
  const now = data.current
  const hours = rows(data.hourly).filter(h => valid(h.time) && h.time > now.time).slice(0, 24)
  const days = rows(data.daily).map(day => ({
    ...day, name: times.weekday(day.time + 43200), date: times.day(day.time + 43200)
  }))
  return { now, hours, days, times, timezone: data.timezone, elevation: data.elevation }
}

export function daylight(now, day) {
  const { sunrise, sunset } = day
  if (!valid(sunrise) || !valid(sunset) || sunrise <= 0 || sunset <= sunrise) return null
  return Math.max(0, Math.min(1, (now.time - sunrise) / (sunset - sunrise)))
}

export function moon(seconds) {
  const cycles = (seconds - Date.UTC(2000, 0, 6, 18, 14) / 1000) / (86400 * 29.530588853)
  const phase = cycles - Math.floor(cycles)
  const names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous',
    'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent']
  return { name: names[Math.round(phase * 8) % 8], phase, light: (1 - Math.cos(phase * Math.PI * 2)) * 50 }
}

// Always derive text from the active units and latest location, including after a unit change.
export function advisories({ now, days }, air, u) {
  const today = days[0]
  const results = []
  const add = (title, detail) => results.push({ title, detail })
  if ([65, 82, 95, 96, 99, 56, 57, 66, 67, 75, 86].includes(now.weather_code)) {
    add(condition(now.weather_code).label, 'Reported in the latest weather estimate.')
  }
  if (today.wind_gusts_10m_max >= 40) add('Strong gusts', 'Peak gusts today around ' + u.speed(today.wind_gusts_10m_max) + '.')
  if (today.uv_index_max >= 8) add('Elevated UV', 'Daily peak UV index of ' + fixed(today.uv_index_max, 1) + '.')
  if (today.temperature_2m_max >= 40) add('High temperature', 'Today’s forecast high is ' + u.temp(today.temperature_2m_max, true) + '.')
  if (valid(today.temperature_2m_min) && today.temperature_2m_min <= 2) {
    add('Low temperature', 'Today’s forecast low is ' + u.temp(today.temperature_2m_min, true) + '.')
  }
  if (today.precipitation_sum >= 20) add('Heavy precipitation', 'Daily total of ' + u.precip(today.precipitation_sum) + ' including snow water equivalent.')
  if (airLevel(air?.us_aqi).index >= 2) {
    add(airLevel(air.us_aqi).label, 'The US air quality index is ' + fixed(air.us_aqi) + '.')
  }
  return results
}
