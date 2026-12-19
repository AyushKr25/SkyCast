import {
  DEFAULT_PLACE, validPlace, dataURL, forecast, condition, units, advisories,
  uvLevel, airLevel, direction, daylight, moon, fixed, percent, valid, missing
} from './weather.js'
import { isNight, paint } from './scene.js'

const $ = id => document.getElementById(id)
const all = selector => document.querySelectorAll(selector)
const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`
const escape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const placeLabel = p => [...new Set([p.name, p.admin1, p.country].filter(Boolean))].join(', ')
const formatTime = () => Math.floor(Date.now() / 1000)
const refreshInterval = 600

function read(key, fallback) {
  try { return localStorage.getItem('skycast' + key) || fallback } catch { return fallback }
}
function save(key, value) {
  try { localStorage.setItem('skycast' + key, value) } catch { /* Storage is optional. */ }
}
function storedPlace() {
  try {
    const p = JSON.parse(read('Place', 'null'))
    if (validPlace(p)) return p
  } catch { /* Ignore corrupt settings. */ }
  return DEFAULT_PLACE
}

let unit = read('Unit') === 'F' ? 'F' : 'C'
let theme = read('Theme', 'auto')
if (!['auto', 'dark', 'light'].includes(theme)) theme = 'auto'
let u = units(unit)
let place, weather, air, checked, failed, page, airPending
let request, requestId = 0, locating = false, lastAttempt = 0
const chart = $('chart')
const modeSwitch = $('modeSwitch')

function paintLandscape() {
  if (weather && page === 'home') paint($('land'), weather, theme)
}

function applySettings() {
  const dark = isNight(theme, weather?.now)
  document.documentElement.classList.toggle('dark', dark)
  $('hero').classList.toggle('night', dark)
  modeSwitch.innerHTML = icon(dark ? 'sun' : 'moon')
  modeSwitch.title = dark ? 'Switch to day mode' : 'Switch to night mode'
  modeSwitch.setAttribute('aria-label', modeSwitch.title)
  document.querySelector('meta[name="theme-color"]').content = dark ? '#141d20' : '#f5f6f3'
  all('[data-theme]').forEach(b => b.setAttribute('aria-pressed', b.dataset.theme === theme))
  all('[data-unit]').forEach(b => b.setAttribute('aria-pressed', b.dataset.unit === unit))
}

function setTheme(value) {
  theme = value
  save('Theme', theme)
  applySettings()
  paintLandscape()
}

function route() {
  const hash = location.hash.slice(1)
  page = ['forecast', 'maps', 'air', 'alerts', 'settings'].includes(hash) ? hash : 'home'
  for (const link of all('.bar a[href^="#"]')) {
    if (link.hash === '#' + page) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  for (const section of all('main > section')) {
    const visible = section.id === page || (section.id === 'outlook' && ['home', 'forecast'].includes(page))
      || (section.id === 'conditions' && page === 'home')
    section.hidden = !visible || (!weather && page !== 'settings')
  }
  $('placeBar').hidden = !weather || page === 'home'
  $('detailsLink').hidden = page === 'forecast'
  $('outlook').classList.toggle('full', page === 'forecast')
  if (weather && page === 'maps') renderMap()
  paintLandscape()
  window.scrollTo(0, 0)
}

// Weather glyphs share the same sun, moon and cloud geometry at every size.
function symbol(row) {
  const { label, kind } = condition(row.weather_code)
  const sun = '<circle fill="#f2a839" cx="16" cy="16" r="8.2"/>' +
    Array.from({ length: 8 }, (_, i) => `<path d="M16 2v3" transform="rotate(${45*i} 16 16)" stroke="#e69b27" stroke-linecap="round" stroke-width="2"/>`).join('')
  const moon = '<path fill="#8293b0" d="M19 3a13 13 0 1 0 10 19A14 14 0 0 1 19 3"/>'
  const orb = row.is_day === 0 ? moon : sun
  const cloud = '<path d="M8 22a6 6 0 0 1 0-12 8.5 8.5 0 0 1 16 1 5.5 5.5 0 1 1 0 11Z" fill="var(--cloud)"/>'
  let art = cloud
  if (kind === 'clear') art = orb
  else if (['fair','partly','showers'].includes(kind)) {
    art = `<g transform="translate(10 -1) scale(.7)">${orb}</g>
      <g transform="translate(0 ${kind === 'showers' ? 3 : 6}) scale(.88)">${cloud}</g>`
  } else if (kind === 'cloud') art = '<g transform="translate(5 0) scale(.86)" opacity=".6">' + cloud + '</g><g transform="translate(0 5)">' + cloud + '</g>'
  if (kind === 'storm') art += '<path fill="#eda129" d="M15 16h7l-5 7h4L11 32l3-8h-4z"/>'
  if (kind === 'snow') art += '<path d="M9 26v.1m7 3v.1m7-3v.1" stroke="var(--blue)" stroke-width="3" stroke-linecap="round"/>'
  if (kind === 'fog') art += '<path d="M4 25h22M9 29h20" stroke="var(--cloud)" stroke-width="2"/>'
  if (['drizzle','sleet','rain','showers'].includes(kind)) art += `<path d="M10 25l-2 4m10-4-2 4${kind === 'drizzle' ? '' : 'm10-4-2 4'}" stroke="var(--blue)" stroke-width="2" stroke-linecap="round"/>`
  if (kind === 'unknown') art = '<path d="M10 16h12" stroke="currentColor" stroke-width="2"/>'
  return `<svg viewBox="0 0 32 32" class="weather" role="img" aria-label="${label}"><title>${label}</title>${art}</svg>`
}

function value(label, number, name) {
  return `<div><small>${name ? icon(name) : ''}${label}</small><strong>${number}</strong></div>`
}
function metric(label, number, detail, name, extra = '') {
  return `<div class="metric">${value(label, number, name)}<small>${detail}</small>${extra}</div>`
}

function renderCurrent() {
  const { now, days: [today], times } = weather
  const name = place.admin1 && !place.name.includes(place.admin1) ? placeLabel(place) :
    [place.name, place.country].filter(Boolean).join(', ')
  const stamp = times.date(now.time) + ' · As of ' + times.clock(now.time) + ' local time'
  document.title = name + ' · SkyCast'
  $('city').textContent = name
  $('placeName').textContent = placeLabel(place)
  $('date').textContent = $('stamp').textContent = stamp
  $('temperature').innerHTML = valid(now.temperature_2m)
    ? u.temp(now.temperature_2m).slice(0, -1) + '<sup>°' + unit + '</sup>' : missing
  $('description').textContent = condition(now.weather_code).label
  $('feels').textContent = 'Feels like ' + u.temp(now.apparent_temperature)
  $('range').innerHTML = `<span>${icon('arrow-up')}High <b>${u.temp(today.temperature_2m_max)}</b></span>
    <span>${icon('arrow-down')}Low <b>${u.temp(today.temperature_2m_min)}</b></span>`
  const compass = valid(now.wind_direction_10m) && now.wind_speed_10m > 0
    ? `<span class="compass" title="Wind from ${direction(now.wind_direction_10m)}"><span style="transform:rotate(${now.wind_direction_10m}deg)"></span></span>` : ''
  const wind = now.wind_speed_10m === 0 ? 'Calm' : direction(now.wind_direction_10m)
  const intervals = valid(now.interval) ? ' · ' + fixed(now.interval / 60) + ' min' : ''
  $('metrics').innerHTML =
    metric('Wind', u.speed(now.wind_speed_10m), wind + ' · gusts ' + u.speed(now.wind_gusts_10m), 'wind', compass) +
    metric('Humidity', percent(now.relative_humidity_2m), 'Dew point ' + u.temp(now.dew_point_2m), 'droplets') +
    metric('Visibility', u.distance(now.visibility), 'At ground level', 'eye') +
    metric('UV index', fixed(now.uv_index, 1), uvLevel(now.uv_index) + ' · peak ' + fixed(today.uv_index_max, 1), 'sun') +
    '<a id="airPreview" href="#air"></a>'
  $('observations').innerHTML = value('Precipitation' + intervals, u.precip(now.precipitation), 'cloud-rain') +
    value('Cloud cover', percent(now.cloud_cover), 'cloud') + value('Sea level pressure', fixed(now.pressure_msl, 0, ' hPa'), 'gauge') +
    value('Sunrise', times.clock(today.sunrise), 'sunrise') + value('Sunset', times.clock(today.sunset), 'sunset')
}

function renderChart(reset = false) {
  const { now, hours, times } = weather
  const field = $('variable').value
  const fmt = { temperature_2m: u.temp, visibility: u.distance, relative_humidity_2m: percent, wind_speed_10m: u.speed }[field]
  const rows = [now, ...hours]
  const values = rows.map(row => row[field]).filter(valid)
  const min = Math.min(...values), max = Math.max(...values)
  const points = rows.map((row, i) => ({
    x: i * 100 + 50,
    y: min === max ? 48 : 80 - 60 * (row[field] - min) / (max - min)
  }))
  let line = '', area = '', dots = '', start
  const cells = rows.map((row, i) => {
    const { x, y } = points[i]
    // Split the paths at unavailable hours. Connecting across a gap would imply a reading.
    if (valid(row[field])) {
      if (i && valid(rows[i-1][field])) {
        const last = points[i-1]
        const step = ` C${last.x+40} ${last.y} ${x-40} ${y} ${x} ${y}`
        line += step
        area += step
      } else {
        start = x
        line += ` M${x} ${y}`
        area += ` M${x} ${y}`
      }
      if (!valid(rows[i+1]?.[field])) area += ` V104 H${start} Z`
      dots += `<circle cx="${x}" cy="${y}" r="4.5"/>`
    }
    const time = i === 0 ? 'Now' : times.hour(row.time)
    const date = times.date(row.time)
    const pop = i ? percent(row.precipitation_probability) : missing
    const amount = fmt(row[field])
    const title = date + ' · ' + times.clock(row.time) + ' · ' + condition(row.weather_code).label +
      (i ? ' · Precipitation chance in preceding hour ' + pop : '')
    return `<div class="hour" title="${title}"><small>${time}</small>${symbol(row)}
      <strong>${amount}</strong><span>${i ? icon('droplet') : ''}${pop}</span></div>`
  })
  const offset = reset ? 0 : chart.scrollLeft
  chart.innerHTML = `<div class="series" style="--length:${rows.length}">${cells.join('')}
    <svg viewBox="0 0 ${100*rows.length} 104" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".2"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
    <path d="${area}" fill="url(#area)"/><path d="${line}" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    <g fill="var(--surface)" stroke="currentColor" stroke-width="2">${dots}</g></svg></div>`
  chart.scrollLeft = offset
  sizeChart()
}
function sizeChart() {
  if (!chart.clientWidth) return
  const width = $('variable').value === 'temperature_2m' ? 72 : 92
  const visible = Math.max(2, Math.floor(chart.clientWidth / width))
  chart.style.setProperty('--visible', Math.min(page === 'forecast' ? 14 : 9, visible))
  updateControls()
}
function updateControls() {
  $('prior').disabled = chart.scrollLeft < 2
  $('next').disabled = chart.scrollLeft + chart.clientWidth >= chart.scrollWidth - 2
  const first = chart.querySelector('.hour')
  if (first?.offsetWidth) {
    const rows = [weather.now, ...weather.hours]
    const width = first.getBoundingClientRect().width
    const index = Math.max(0, Math.min(rows.length - 1, Math.round(chart.scrollLeft / width)))
    const count = Math.round(chart.clientWidth / width)
    const start = rows[index], end = rows[Math.min(index + count - 1, rows.length - 1)]
    $('hourNote').textContent = weather.times.date(start.time) === weather.times.date(end.time)
      ? weather.times.date(start.time) : weather.times.day(start.time) + ' – ' + weather.times.day(end.time)
  }
}

function renderWeek() {
  const { days, times } = weather
  const lows = days.map(d => d.temperature_2m_min).filter(valid)
  const highs = days.map(d => d.temperature_2m_max).filter(valid)
  const bottom = Math.min(...lows), span = Math.max(...highs) - bottom || 1
  $('days').innerHTML = days.map((day, i) => {
    const { temperature_2m_min: lo, temperature_2m_max: hi } = day
    const bar = valid(lo) && valid(hi) ?
      `<span style="left:${100*(lo-bottom)/span}%;width:${100*(hi-lo)/span}%"></span>` : ''
    const extra = page === 'forecast' ? `
      <div class="more"><span>${day.date}</span><span>${condition(day.weather_code).label}</span>
      <span>Peak chance <b>${percent(day.precipitation_probability_max)}</b></span>
      <span>Precipitation <b>${u.precip(day.precipitation_sum)}</b></span>
      <span>Max wind <b>${u.speed(day.wind_speed_10m_max)}</b></span></div>` : ''
    return `<div class="day"><div class="summary"><span>${i ? day.name : 'Today'}</span>${symbol(day)}
      <span class="low">${u.temp(lo)}</span><div class="track">${bar}</div><b>${u.temp(hi)}</b></div>${extra}</div>`
  }).join('')
  const progress = daylight(weather.now, days[0])
  const x = progress === null ? 0 : 20 + progress * 280
  const y = 100 - 80 * Math.sin((progress || 0) * Math.PI)
  const moonData = moon(weather.now.time)
  const waxing = moonData.phase < 0.5 ? 1 : 0
  const rx = Math.abs(Math.cos(2 * Math.PI * moonData.phase)) * 40
  const phasePath = `M50 10A40 40 0 0 ${waxing} 50 90A${rx} 40 0 0 ${moonData.light < 50 ? 1-waxing : waxing} 50 10`
  const duration = progress === null ? null : Math.round((days[0].sunset - days[0].sunrise)/60)
  const arc = Array.from({length: 81}, (_, i) => [20 + i * 3.5, 100 - 80 * Math.sin(i * Math.PI / 80)].join(',')).join(' ')
  $('forecast').innerHTML = `<div class="panel"><h2>Daylight</h2>
    <div class="sun">
      <svg viewBox="0 0 320 116" aria-hidden="true">
        <polyline points="${arc}" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 4"/>
        ${progress !== null && weather.now.is_day ? `<circle cx="${x}" cy="${y}" r="10" fill="#eea13a"/>` : ''}
      </svg>
      <span>${duration === null ? 'Times unavailable' : Math.floor(duration/60) + 'h ' + duration%60 + 'm'}</span>
      <div>Sunrise <b>${times.clock(days[0].sunrise)}</b></div><div>Sunset <b>${times.clock(days[0].sunset)}</b></div>
    </div></div>
    <div class="panel"><h2>Moon phase</h2><div class="phase">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" fill="#30434e"/>
        <path d="${phasePath}" fill="#f9da97"/></svg>
      <div><h3>${moonData.name}</h3><p>About ${percent(moonData.light)} illuminated</p></div>
    </div></div>`
}

function renderAir() {
  const level = airLevel(air?.us_aqi)
  const label = airPending ? 'Checking…' : level.label
  const reading = fixed(air?.us_aqi)
  $('airPreview').innerHTML = metric('Air quality', reading + ' <span class="scale-label">US AQI</span>', label, 'leaf', icon('arrow-up-right'))
  const items = [
    ['PM2.5', 'pm2_5'], ['PM10', 'pm10'], ['Ozone', 'ozone'], ['Nitrogen dioxide', 'nitrogen_dioxide'],
    ['Sulphur dioxide', 'sulphur_dioxide'], ['Carbon monoxide', 'carbon_monoxide']
  ]
  const scale = ['Good', 'Moderate', 'Sensitive groups', 'Unhealthy', 'Very unhealthy', 'Hazardous']
  const ranges = ['0–50', '51–100', '101–150', '151–200', '201–300', '301+']
  const estimate = airPending ? 'Checking air quality…' : air ? 'Model estimate for ' +
    weather.times.date(air.time) + ' · ' + weather.times.clock(air.time) : 'Air quality data is unavailable.'
  $('air').innerHTML = `<div class="heading"><h1>Air quality</h1><button data-refresh>${icon('refresh-cw')}Refresh</button></div>
    <p>${estimate}</p>
    <div class="air-reading"><div>${reading}<small>US AQI</small></div>
      <div><h2>${label}</h2><p>${airPending ? '' : level.description}</p></div>
      ${value('European AQI', fixed(air?.european_aqi))}</div>
    <div class="scale">${scale.map((name,i) => `<div class="${i === level.index ? 'selected' : ''}">
      <b>${ranges[i]}</b><small>${name}</small></div>`).join('')}</div>
    <h2>Pollutants <small>µg/m³</small></h2>
    <div class="values pollutants">${items.map(([name,key]) => value(name, fixed(air?.[key], 1))).join('')}</div>
    <p>Estimates from <a href="https://atmosphere.copernicus.eu/">CAMS</a> via <a href="https://open-meteo.com/en/docs/air-quality-api">Open-Meteo</a> can differ from local monitors.
    <a href="https://www.airnow.gov/aqi/aqi-basics/">US AQI guide ${icon('arrow-up-right')}</a></p>`
  const notes = advisories(weather, air, u)
  $('count').hidden = !notes.length
  $('count').textContent = notes.length
  $('alerts').innerHTML = `<h1>Weather alerts</h1>
    <p>SkyCast flags forecast thresholds for today. Check your local weather service for official warnings.</p>
    ${notes.map(({title, detail}) => `<article><h3>${title}</h3><p>${detail}</p></article>`).join('') ||
    '<article>No thresholds reached in the available readings.</article>'}
    ${!valid(air?.us_aqi) ? '<p>' + estimate + '</p>' : ''}`
}

function renderMap() {
  const { latitude: lat, longitude: lon } = place
  const box = [lon - 0.06, lat - 0.06, lon + 0.06, lat + 0.06]
  const params = new URLSearchParams({ bbox: box.join(','), layer: 'mapnik', marker: lat + ',' + lon })
  const url = 'https://www.openstreetmap.org/export/embed.html?' + params
  if ($('map').src !== url) $('map').src = url
  $('openMap').href = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=13/${lat}/${lon}`
  const zone = weather.times.zone(weather.now.time).split('GMT').pop() || '+00:00'
  $('geography').innerHTML = value('Coordinates', lat.toFixed(4) + ', ' + lon.toFixed(4)) +
    value('Time zone', escape(weather.timezone)) + value('UTC offset', zone) +
    value('Model elevation', u.elevation(weather.elevation))
}

function render(reset = false) {
  applySettings()
  if (!weather) return
  renderCurrent()
  renderAir()
  renderChart(reset)
  renderWeek()
  paintLandscape()
  if (page === 'maps') renderMap()
  freshness()
}

function freshness() {
  if (!weather) return
  const age = formatTime() - weather.now.time
  const stale = age > 2700 || formatTime() - checked > 1200
  $('freshness').textContent = (stale ? 'Older estimate · ' : 'Weather estimate · ') +
    weather.times.date(weather.now.time) + ' · ' + weather.times.clock(weather.now.time)
  $('freshness').classList.toggle('old', stale)
  if (stale && $('message').hidden && !request) notify('Showing an older forecast for ' + place.name + '.', place)
}

function notify(text, retry) {
  failed = retry
  $('message').hidden = false
  $('message').querySelector('span').textContent = text
  $('retry').hidden = !retry
  $('dismiss').hidden = !weather && !!retry
}

async function get(url, signal, timeout = 12000) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, timeout)
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' })
    if (!response.ok) throw new Error('Request failed')
    const result = await response.json()
    if (result.error) throw new Error('Provider error')
    return result
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}

// Commit a location only once weather has loaded. The air request is independent
// and can complete later, but may never populate another city's readings.
async function load(target, silent = false) {
  lastAttempt = formatTime()
  const id = ++requestId
  locating = false
  request?.abort()
  request = new AbortController()
  const { signal } = request
  const changed = !place || target.latitude !== place.latitude || target.longitude !== place.longitude
  $('loading').hidden = silent
  $('loading').textContent = 'Checking weather for ' + target.name + '…'
  if (!silent) $('message').hidden = true
  const airResult = get(dataURL(target, true), signal).catch(() => null)
  try {
    const result = forecast(await get(dataURL(target), signal))
    if (id !== requestId) return
    place = target
    weather = result
    checked = formatTime()
    save('Place', JSON.stringify(place))
    air = null
    airPending = true
    $('loading').hidden = true
    if (!silent || failed === target) $('message').hidden = true
    render(changed)
    if (changed || !silent) route()
    const data = await airResult
    if (id !== requestId) return
    airPending = false
    if (valid(data?.current?.time)) air = data.current
    renderAir()
  } catch {
    if (id !== requestId) return
    const fallback = weather ? ' Showing the last forecast for ' + place.name + '.' : ' Check your connection.'
    notify('Couldn’t update ' + target.name + '.' + fallback, target)
  } finally {
    if (id === requestId) {
      request = null
      $('loading').hidden = true
      freshness()
    }
  }
}

let searchTimer, searchRequest, matches = [], active = -1
const input = $('query'), results = $('results')
function closeSearch() {
  clearTimeout(searchTimer)
  searchRequest?.abort()
  results.hidden = true
  input.setAttribute('aria-expanded', 'false')
  input.removeAttribute('aria-activedescendant')
  active = -1
  matches = []
}
function choose(item) {
  if (!item) return
  closeSearch()
  input.value = ''
  input.blur()
  location.hash = 'home'
  load({ name: item.name, admin1: item.admin1 || '', country: item.country || '',
    latitude: item.latitude, longitude: item.longitude })
}
async function search(selectFirst = false) {
  closeSearch()
  const name = input.value.trim()
  if (name.length < 2) return
  searchRequest = new AbortController()
  const { signal } = searchRequest
  const params = new URLSearchParams({ name, count: 8, language: 'en', format: 'json' })
  results.hidden = false
  results.textContent = 'Searching…'
  input.setAttribute('aria-expanded', 'true')
  try {
    const response = await get('https://geocoding-api.open-meteo.com/v1/search?' + params, signal, 8000)
    if (signal.aborted) return
    matches = (response.results || []).filter(validPlace)
    if (!matches.length) { results.textContent = 'No cities found'; return }
    if (selectFirst) { choose(matches[0]); return }
    results.innerHTML = matches.map((match, i) => `
      <div role="option" id="option-${i}" data-index="${i}" aria-selected="false">
        <b>${escape(match.name)}</b><small>${escape([match.admin1, match.country].filter(Boolean).join(', '))}</small>
      </div>`).join('')
  } catch {
    if (!signal.aborted) results.textContent = 'Search unavailable. Try again.'
  }
}

input.addEventListener('input', () => {
  closeSearch()
  if (input.value.trim().length >= 2) searchTimer = setTimeout(search, 250)
})
input.addEventListener('keydown', event => {
  if (event.key === 'Escape' || event.key === 'Tab') return closeSearch()
  if (event.key === 'Enter') {
    event.preventDefault()
    return matches.length ? choose(matches[Math.max(0, active)]) : search(true)
  }
  if (!matches.length || !['ArrowUp','ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const step = event.key === 'ArrowDown' ? 1 : -1
  active = active < 0 && step < 0 ? matches.length - 1 : (active + step + matches.length) % matches.length
  Array.from(results.children).forEach((el,i) => el.setAttribute('aria-selected', i === active))
  input.setAttribute('aria-activedescendant', 'option-' + active)
  results.children[active].scrollIntoView({ block: 'nearest' })
})
results.addEventListener('click', event => choose(matches[event.target.closest('[data-index]')?.dataset.index]))

let locateId = 0
function locate() {
  if (!navigator.geolocation) return notify('Location services unavailable. Search for a city.')
  const id = ++locateId
  const version = requestId
  locating = true
  closeSearch()
  notify('Finding your location…')
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    if (version !== requestId || id !== locateId) return
    const latitude = Number(coords.latitude.toFixed(4))
    const longitude = Number(coords.longitude.toFixed(4))
    const query = new URLSearchParams({ latitude, longitude, localityLanguage: 'en' })
    const data = await get('https://api.bigdatacloud.net/data/reverse-geocode-client?' + query, null, 4500).catch(() => null)
    if (version !== requestId || id !== locateId) return
    choose({ latitude, longitude, name: data?.city || data?.locality || 'My location',
      admin1: data?.principalSubdivision, country: data?.countryName })
  }, () => {
    if (version !== requestId || id !== locateId) return
    locating = false
    notify('Couldn’t get your location. Search for a city or allow location access.', weather ? null : storedPlace())
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 })
}

for (const item of all('[data-icon]')) item.outerHTML = icon(item.dataset.icon)
document.addEventListener('click', event => {
  const el = event.target
  if (el.closest('.bar a')?.hash === '#' + page) {
    event.preventDefault()
    window.scrollTo(0, 0)
  }
  if (!el.closest('.search')) closeSearch()
  if (el.closest('[data-search]')) {
    input.focus()
    input.select()
    window.scrollTo(0, 0)
  }
  if (el.closest('[data-refresh]')) load(place || storedPlace())
  const choice = el.closest('[data-unit], [data-theme]')
  if (choice?.dataset.unit) {
    unit = choice.dataset.unit
    u = units(unit)
    save('Unit', unit)
    render()
  }
  if (choice?.dataset.theme) setTheme(choice.dataset.theme)
})
modeSwitch.onclick = () => setTheme(isNight(theme, weather?.now) ? 'light' : 'dark')
$('locate').onclick = locate
$('retry').onclick = () => load(failed)
$('dismiss').onclick = () => { $('message').hidden = true }
$('variable').onchange = () => renderChart()
chart.onscroll = updateControls
for (const [button, step] of [['prior', -1], ['next', 1]]) {
  $(button).onclick = () => chart.scrollBy({ left: step * chart.clientWidth, behavior:
    matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}
new ResizeObserver(paintLandscape).observe($('hero'))
new ResizeObserver(sizeChart).observe(chart)
window.addEventListener('hashchange', () => {
  route()
  if (weather) {
    renderWeek()
    sizeChart()
  }
})

function checkForUpdates() {
  if (!document.hidden && !request && !locating && place && formatTime() - lastAttempt >= refreshInterval) load(place, true)
}
setInterval(checkForUpdates, 30000)
document.addEventListener('visibilitychange', checkForUpdates)
window.addEventListener('online', () => {
  if (!request && !locating) load(failed || place || storedPlace())
})
applySettings()
route()
load(storedPlace())
