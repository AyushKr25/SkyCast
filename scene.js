// A small landscape printed in layers. Coordinates use a 1200 by 320 design
// space. A seeded generator keeps the terrain still when the forecast updates.
import { condition, daylight } from './weather.js'

function randomSource() {
  let seed = 4321
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const palettes = {
  day: ['#a6d4df', '#fff0cd', '#eff5ed', '#a6bcb0', '#779f96', '#4c847c', '#28625d', '#123f40', '#99c7bd', '#fff7db'],
  dusk: ['#b4bdcc', '#ffcf96', '#ffeece', '#c4a48b', '#9a8780', '#696d72', '#425965', '#213e49', '#d9b293', '#fff2d4'],
  grey: ['#98b0bf', '#e1e5de', '#e9efed', '#99abb0', '#82989e', '#59777f', '#365763', '#203e4b', '#90aab0', '#edf2ef'],
  night: ['#12243c', '#5e7487', '#152a3a', '#4d6575', '#3b5469', '#2c4457', '#193444', '#0d2330', '#476979', '#c3d5d6']
}

export function paint(canvas, weather) {
  const { now, days } = weather
  const day = now.is_day !== 0
  const kind = condition(now.weather_code).kind
  const grey = !['clear', 'fair', 'partly'].includes(kind)
  const position = daylight(now, days[0]) ?? 0.5
  const dusk = position < 0.13 || position > 0.87
  const palette = !day ? 'night' : grey ? 'grey' : dusk ? 'dusk' : 'day'
  const [sky, horizon, paper, far, middle, slope, wood, ink, lake, light] = palettes[palette]
  const { clientWidth: width, clientHeight: height } = canvas
  if (!width || !height) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = width * ratio
  canvas.height = height * ratio
  const c = canvas.getContext('2d')
  if (!c) return
  let random = randomSource()
  const mobile = window.matchMedia('(max-width: 708px)').matches
  const scale = mobile ? width / 760 : Math.min(width / 1200, height / 310)
  const left = 1200 - width / scale
  const top = 320 - height / scale
  c.setTransform(scale * ratio, 0, 0, scale * ratio, -left * scale * ratio, -top * scale * ratio)

  function rect(x, y, w, h, fill) {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }
  function disc(x, y, radius, color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x, y, radius, 0, 2 * Math.PI)
    c.fill()
  }
  function shape(points, fill, weight = 0) {
    c.beginPath()
    for (const [x, y] of points) c.lineTo(x, y)
    if (weight) {
      c.lineWidth = weight
      c.strokeStyle = fill
      c.stroke()
    } else {
      c.fillStyle = fill
      c.fill()
    }
  }
  function wash(x1, y1, x2, y2, color, end) {
    const g = c.createLinearGradient(x1, y1, x2, y2)
    g.addColorStop(0, color)
    g.addColorStop(1, end)
    return g
  }

  rect(left, top, 1200 - left, 320 - top, wash(0, Math.max(top, -220), 0, 220, sky, horizon))
  const sunX = 650 + position * 335
  const sunY = 171 - 94 * Math.sin(position * Math.PI)
  if (!day && !grey) {
    for (let i = 0; i < 100; i++) disc(400 + random() * 800, top + random() * (175 - top), random() + 0.3, '#fff8de9c')
    disc(848, 80, 36, '#f8eed6')
    disc(836, 70, 34, '#2a4159')
  } else if (!grey) {
    disc(sunX, sunY, 54, '#fff2c849')
    disc(sunX, sunY, 44, wash(0, sunY - 44, 0, sunY + 44, '#fff1a9', '#ffb544'))
  }

  // Long, broken banks of cloud. More cover closes the gaps in the sky.
  const amount = Math.max(0, Math.min(100, now.cloud_cover || 0))
  for (let i = 0; i < 7 + amount / 6; i++) {
    const x = 380 + random() * 880
    const y = 28 + random() * 131
    const w = (55 + random() * 110) * (1 + amount / 160)
    c.globalAlpha = (day ? 0.48 : 0.09) * (0.4 + random() * 0.6)
    c.beginPath()
    c.moveTo(x - w, y)
    for (let j = -5; j <= 5; j++) {
      const xx = x + j * w / 6
      const h = (6 - Math.abs(j)) * (0.4 + random()) * (2 + amount / 22)
      c.quadraticCurveTo(xx - w / 12, y - h * 1.7, xx, y - h * 0.55)
    }
    c.lineTo(x + w, y)
    c.fillStyle = light
    c.fill()
    rect(x - w * 0.7, y + 4, w * 0.75, 1.5, light)
  }
  c.globalAlpha = 1

  random = randomSource()
  // Subdivide each ridge to give its silhouette a cut-paper edge.
  function ridge(points, color, floor, roughness) {
    const outline = [points[0]]
    function edge([x, y], [xx, yy]) {
      if (xx - x < 3) return outline.push([xx, yy])
      const mid = [(x + xx) / 2, (y + yy) / 2 + (random() - 0.5) * Math.pow(xx - x, 0.64) * roughness]
      edge([x, y], mid)
      edge(mid, [xx, yy])
    }
    points.slice(1).forEach((p, i) => edge(points[i], p))
    shape([...outline, [1200, floor], [left, floor]], color)
    return outline
  }
  ridge([[left, 191], [375, 140], [515, 176], [596, 121], [664, 162], [754, 113], [841, 171],
    [910, 131], [942, 139], [1025, 93], [1120, 135], [1200, 96]], wash(0, 120, 0, 235, far, horizon), 240, 1.4)
  ridge([[left, 215], [418, 151], [553, 187], [641, 157], [735, 200], [858, 156], [890, 174],
    [1000, 148], [1133, 121], [1200, 161]], wash(0, 152, 0, 246, middle, far), 248, 1)
  ridge([[left, 254], [475, 181], [570, 203], [625, 187], [773, 233], [855, 214], [923, 180],
    [973, 175], [1076, 141], [1200, 167]], wash(0, 170, 0, 247, slope, middle), 250, 0.7)

  rect(left, 242, 1200 - left, 80, wash(0, 242, 0, 320, light, lake))
  for (let i = 0; i < 330; i++) {
    const x = 490 + random() * 580
    const y = 244 + random() * 78
    rect(x, y, random() * 38, random() * 1.6, Math.abs(x - sunX) < random() * 76 ? light : middle + '4a')
  }

  function pine(x, y, size, color) {
    const b = size * 0.2
    rect(x - size * 0.018, y - size, size * 0.036, size, color)
    for (let i = 0; i < 7; i++) {
      const yy = y - size + i * size * 0.11
      const w = b * (0.35 + i * 0.11) * (0.7 + random() * 0.5)
      shape([[x, yy], [x - w * 0.6, yy + size * 0.16], [x - w, yy + size * 0.22],
        [x, yy + size * 0.19], [x + w, yy + size * 0.23], [x + w * 0.5, yy + size * 0.14]], color)
    }
  }
  function forest(points, color, height, floor = 330) {
    const edge = ridge(points, color, floor, 0.55)
    for (const [x, y] of edge) {
      if (y < 320) pine(x, y + 3, 4 + random() * height, color)
    }
  }
  forest([[left, 245], [460, 204], [560, 225], [641, 229], [711, 251], [1200, 264]], wood, 13, 254)
  forest([[left, 265], [845, 258], [934, 229], [1015, 212], [1114, 164], [1200, 147]], wood, 21, 260)
  forest([[left, 290], [473, 246], [592, 255], [723, 294], [823, 315], [1200, 334]], slope, 19)
  forest([[left, 297], [533, 276], [684, 327], [787, 329], [955, 268], [1036, 241], [1090, 235], [1200, 199]], ink, 24)

  // Weather lookout on the near headland.
  for (const x of [1024, 1060]) {
    const foot = x === 1024 ? 1013 : 1071
    shape([[foot, 248], [x, 176]], ink, 5)
    shape([[foot, 243], [2084 - x, 177]], ink, 3)
  }
  rect(1014, 215, 56, 3, ink)
  rect(1007, 174, 70, 6, ink)
  rect(1018, 147, 48, 28, ink)
  for (let i = 0; i < 5; i++) rect(1021 + 9 * i, 149, 7, 13, i < 3 ? '#ffcf76' : middle)
  rect(1018, 165, 48, 5, '#b96039')
  rect(1007, 162, 70, 2, ink)
  for (let i = 0; i < 9; i++) rect(1007 + 8.5 * i, 162, 1.6, 14, ink)
  shape([[1009, 147], [1041, 133], [1075, 147]], ink)
  shape([[1008, 146], [1041, 132], [1051, 144]], '#c16a43')
  rect(1040, 106, 2, 31, ink)
  rect(1031, 114, 20, 1.8, ink)
  shape([[1035, 110], [1027, 115], [1035, 119]], ink)
  shape([[1046, 115], [1055, 110], [1055, 119]], ink)
  for (const [x,y,h] of [[883,303,48],[904,289,61],[968,274,82],[990,263,58],[1094,250,73],
    [1110,247,112],[1140,249,90],[1168,243,153],[1198,254,123],[575,302,53],[603,309,40]]) pine(x, y, h, ink)

  if (!grey && day) {
    for (const [x, y, w] of [[650,74,10], [682,85,7], [696,65,6], [628,94,5]]) {
      shape([[x-w,y-4], [x-4,y-3], [x,y], [x+3,y-4], [x+w,y-6]], ink, 1.8)
    }
  }
  if (kind === 'fog') rect(left, top, 1200 - left, 320 - top, paper + '66')
  if (['snow', 'rain', 'showers', 'drizzle', 'storm', 'sleet'].includes(kind)) {
    for (let i = 0; i < 420; i++) {
      const x = 360 + random() * 850
      const y = top + random() * (320 - top)
      if (kind === 'snow') disc(x, y, random() * 2.5, '#ffffffca')
      else shape([[x, y], [x-4, y + random() * 18]], '#ffffff70', 1)
    }
  }

  if (mobile) {
    const fade = Math.min(5, top + 178 / scale)
    rect(left, top, 800, -top + fade, paper)
    rect(left, fade - 1, 800, 105, wash(0, fade, 0, fade + 103, paper, paper + '00'))
  } else {
    const last = Math.max(620, left + 448 / scale)
    const veil = wash(left + 150 / scale, 0, last + 40, 0, paper, paper + '00')
    veil.addColorStop(0.42, paper + 'f2')
    rect(left, top, 1200 - left, 320 - top, veil)
  }

  // Subtle grain keeps broad, flat regions tactile at either pixel density.
  const tile = document.createElement('canvas')
  tile.width = tile.height = 128
  const t = tile.getContext('2d')
  const pixels = t.createImageData(128, 128)
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data.fill(random() > 0.5 ? 255 : 0, i, i + 3)
    pixels.data[i + 3] = random() * 14
  }
  t.putImageData(pixels, 0, 0)
  c.resetTransform()
  rect(0, 0, canvas.width, canvas.height, c.createPattern(tile, 'repeat'))
}
