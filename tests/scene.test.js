import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isNight, sceneFor } from '../scene.js'

const scene = (code, day = 1, time = 150) => sceneFor({
  now: { time, weather_code: code, is_day: day },
  // A storm in the daily summary must not override the current weather.
  days: [{ sunrise: 100, sunset: 200, weather_code: 95 }]
})

test('the selected city’s current weather determines the landscape, by day and night', () => {
  const groups = {
    lookout: [0, 1], meadow: [2], valley: [3], bridge: [45, 48],
    coast: [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99],
    alpine: [56, 57, 66, 67, 71, 73, 75, 77, 85, 86]
  }
  for (const [landscape, codes] of Object.entries(groups)) {
    for (const code of codes) {
      const day = scene(code), night = scene(code, 0)
      assert.equal(day.landscape, landscape)
      assert.equal(night.landscape, landscape)
      assert.notEqual(day.palette, night.palette)
      assert.notEqual(day.kind, 'unknown')
    }
  }
})

test('light, moderate and heavy precipitation are visually distinct', () => {
  for (const [a, b, c] of [[51, 53, 55], [61, 63, 65], [71, 73, 75], [80, 81, 82]]) {
    assert.ok(scene(a).intensity < scene(b).intensity)
    assert.ok(scene(b).intensity < scene(c).intensity)
  }
  assert.equal(scene(67).kind, 'sleet')
  assert.equal(scene(75).kind, 'snow')
  assert.equal(scene(95).kind, 'storm')
  assert.notEqual(scene(95).palette, scene(65).palette)
})

test('manual mode changes only the lighting, while Auto follows the current city', () => {
  for (const code of [0, 2, 3, 45, 65, 75, 95]) {
    for (const is_day of [0, 1]) {
      const now = Object.freeze({ time: is_day ? 150 : 230, weather_code: code, is_day })
      const weather = { now, days: [{ sunrise: 100, sunset: 200 }] }
      const day = sceneFor(weather, 'light')
      const night = sceneFor(weather, 'dark')
      assert.equal(day.day, true)
      assert.equal(night.day, false)
      assert.notEqual(day.palette, night.palette)
      for (const key of ['kind', 'landscape', 'intensity']) assert.equal(day[key], night[key])
      assert.deepEqual(sceneFor(weather, 'auto'), is_day ? day : night)
      assert.equal(day.position, 0.5)
    }
  }
})

test('manual modes work before weather loads', () => {
  assert.equal(isNight('dark'), true)
  assert.equal(isNight('light'), false)
  assert.equal(isNight('auto'), false)
})

test('local daylight controls dawn, noon and sunset, even with missing polar events', () => {
  assert.equal(scene(0, 1, 105).palette, 'dusk')
  assert.equal(scene(0, 1, 150).palette, 'day')
  assert.equal(scene(0, 1, 195).palette, 'dusk')
  const polar = sceneFor({ now: { weather_code: 0, is_day: 0 }, days: [{}] })
  assert.equal(polar.palette, 'night')
  assert.equal(scene(null).kind, 'unknown')
  assert.equal(scene(999).kind, 'unknown')
})
