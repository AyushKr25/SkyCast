import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  airLevel, advisories, condition, dataURL, daylight, DEFAULT_PLACE, direction,
  forecast, localTime, missing, moon, percent, units, uvLevel, validPlace
} from '../weather.js'

const time = stamp => Date.parse(stamp) / 1000
const start = time('2026-12-18T18:30:00Z')
function sample() {
  return {
    timezone: 'Asia/Kolkata',
    current: { time: start + 13 * 3600 + 900, temperature_2m: 18.2 },
    hourly: {
      time: Array.from({ length: 48 }, (_, i) => start + i * 3600),
      temperature_2m: Array.from({ length: 48 }, (_, i) => i),
      precipitation_probability: Array.from({ length: 48 }, (_, i) => i * 2)
    },
    daily: { time: [start, start + 86400] }
  }
}

test('current model reading stays distinct from hourly values and probabilities', () => {
  const { now, hours, days, times } = forecast(sample())
  assert.equal(now.temperature_2m, 18.2)
  assert.equal(times.clock(now.time), '1:15 PM')
  assert.equal(hours.length, 24)
  assert.equal(hours[0].temperature_2m, 14)
  assert.equal(hours[0].precipitation_probability, 28)
  assert.equal(times.hour(hours[0].time), '2 PM')
  assert.equal(times.hour(hours.at(-1).time), '1 PM')
  assert.equal(days[0].name, 'Sat')
})

test('an exact current hour is never repeated and a missing hour is not invented', () => {
  const response = sample()
  response.current.time = start + 23 * 3600
  response.hourly.temperature_2m[24] = null
  const { hours } = forecast(response)
  assert.equal(hours.length, 24)
  assert.equal(hours[0].time, start + 86400)
  assert.equal(hours[0].temperature_2m, null)
})

test('local clock handles fractional offsets and DST skips and repeats', () => {
  assert.equal(localTime('Asia/Kathmandu').clock(time('2026-07-01T00:00:00Z')), '5:45 AM')
  const ny = localTime('America/New_York')
  assert.equal(ny.clock(time('2026-03-08T06:30:00Z')), '1:30 AM')
  assert.equal(ny.clock(time('2026-03-08T07:30:00Z')), '3:30 AM')
  const autumn = sample()
  autumn.timezone = 'America/New_York'
  autumn.daily.time = ['2026-11-01T04:00:00Z','2026-11-02T04:00:00Z'].map(time)
  assert.deepEqual(forecast(autumn).days.map(d => d.name), ['Sun','Mon'])
})

test('missing measurements never become zero or imply clear weather', () => {
  for (const n of [null, undefined, NaN, '', Infinity]) {
    for (const format of Object.values(units('F'))) assert.equal(format(n), missing)
    assert.equal(percent(n), missing)
    assert.equal(direction(n), missing)
    assert.equal(uvLevel(n), missing)
    assert.equal(airLevel(n).index, -1)
    assert.equal(condition(n).kind, 'unknown')
  }
  assert.equal(percent(0), '0%')
  assert.equal(condition(0).kind, 'clear')
  assert.equal(direction(359), 'N')
  assert.equal(direction(225), 'SW')
})

test('units convert temperatures, speeds, distances, water and altitude consistently', () => {
  const us = units('F')
  assert.equal(us.temp(0, true), '32°F')
  assert.equal(us.temp(-40), '-40°')
  assert.equal(us.speed(80), '50 mph')
  assert.equal(us.distance(1609.344), '1 mi')
  assert.equal(us.precip(25.4), '1 in')
  assert.equal(us.elevation(30.48), '100 ft')
  assert.equal(units('C').temp(-0.1), '0°')
})

test('air and UV categories match the displayed precision at boundaries', () => {
  assert.deepEqual([0,50,51,100,101,150,151,200,201,300,301].map(n => airLevel(n).index),
    [0,0,1,1,2,2,3,3,4,4,5])
  assert.equal(airLevel(100.6).label, 'Unhealthy for sensitive groups')
  assert.deepEqual([0,3,6,8,11].map(uvLevel), ['Low','Moderate','High','Very high','Extreme'])
})

test('rebuilding advisories uses the new unit and ignores null daily lows', () => {
  const weather = forecast(sample())
  Object.assign(weather.days[0], { temperature_2m_min: null, wind_gusts_10m_max: 80 })
  const metric = advisories(weather, null, units('C'))
  const us = advisories(weather, { us_aqi: 151 }, units('F'))
  assert.equal(metric.length, 1)
  assert.match(metric[0].detail, /80 km\/h/)
  assert.equal(us.length, 2)
  assert.match(us[0].detail, /50 mph/)
  assert.equal(us[1].title, 'Unhealthy')
})

test('unknown solar events have no progress and moon light stays bounded', () => {
  const events = { sunrise: 100, sunset: 300 }
  assert.deepEqual([0, 200, 400].map(t => daylight({ time: t }, events)), [0, 0.5, 1])
  assert.equal(daylight({ time: start }, { sunrise: null, sunset: null }), null)
  assert.equal(moon(time('2000-01-06T18:14:00Z')).light, 0)
  assert.ok(moon(start).light >= 0 && moon(start).light <= 100)
})

test('invalid saved places and broken forecast responses cannot be committed', () => {
  assert.equal(validPlace(DEFAULT_PLACE), true)
  assert.equal(validPlace({ ...DEFAULT_PLACE, latitude: null }), false)
  assert.equal(validPlace({ ...DEFAULT_PLACE, longitude: 181 }), false)
  assert.equal(validPlace(null), false)
  assert.throws(() => forecast({ current: {} }))
  assert.throws(() => forecast({ ...sample(), daily: { time: [] } }))
  for (const air of [true, false]) {
    const url = new URL(dataURL(DEFAULT_PLACE, air))
    assert.equal(url.searchParams.get('timezone'), 'auto')
    assert.equal(url.searchParams.get('timeformat'), 'unixtime')
  }
})
