// Weather scenes printed in layers. Coordinates use a 1200 by 320 design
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
  field: ['#79b9d2', '#ffebbf', '#eef5e8', '#a0b29f', '#718f83', '#789963', '#496f53', '#21493e', '#d4b257', '#fff8dd'],
  fog: ['#b3c6c6', '#ffedd8', '#edf2ef', '#b3c1be', '#91a5a7', '#738b90', '#506f75', '#304e55', '#a7bdbe', '#faf4e6'],
  coast: ['#4b687d', '#beced2', '#e2ecee', '#7d96a2', '#577985', '#3b6475', '#2c5360', '#162f40', '#467887', '#c8d9da'],
  storm: ['#2a304a', '#acabbf', '#e6e8ef', '#777b99', '#525a7b', '#40496b', '#2d3a59', '#19253e', '#475576', '#d7dcf4'],
  snow: ['#809eb6', '#e2edf1', '#f0f6fa', '#bbcfdc', '#91aec4', '#6f8ba6', '#41617e', '#223e59', '#b7cfe1', '#f9fdff'],
  night: ['#12243c', '#5e7487', '#152a3a', '#4d6575', '#3b5469', '#2c4457', '#193444', '#0d2330', '#476979', '#c3d5d6'],
  snowNight: ['#1c2b48', '#7586ac', '#192a42', '#657999', '#4b6385', '#364e76', '#213b5d', '#102640', '#647e9d', '#b2c9e1'],
  stormNight: ['#121324', '#554e75', '#1a2032', '#4e4967', '#373858', '#2e304c', '#22263f', '#111729', '#363e60', '#a099c1']
}

const landscapes = {
  clear: 'lookout', fair: 'lookout', partly: 'meadow', cloud: 'valley', fog: 'bridge',
  drizzle: 'coast', rain: 'coast', showers: 'coast', storm: 'coast',
  snow: 'alpine', sleet: 'alpine', unknown: 'valley'
}

export function isNight(theme, now) {
  return theme === 'dark' || (theme === 'auto' && now?.is_day === 0)
}

// Appearance only changes the lighting. The current reading sets the weather.
export function sceneFor({ now, days }, theme = 'auto') {
  const { kind } = condition(now.weather_code)
  const landscape = landscapes[kind]
  const day = !isNight(theme, now)
  // After sunset a manual Day view needs a visible sun above the horizon.
  const position = day && now.is_day === 0 ? 0.5 : daylight(now, days[0]) ?? 0.5
  const dusk = position < 0.13 || position > 0.87
  const daytimeColors = {
    lookout: dusk ? 'dusk' : 'day', meadow: dusk ? 'dusk' : 'field', valley: 'grey',
    bridge: 'fog', coast: kind === 'storm' ? 'storm' : 'coast', alpine: 'snow'
  }
  const nightColors = { storm: 'stormNight', snow: 'snowNight', sleet: 'snowNight' }
  const palette = day ? daytimeColors[landscape] : nightColors[kind] || 'night'
  const heavy = [55, 57, 65, 67, 75, 82, 86, 99].includes(now.weather_code)
  const light = [51, 56, 61, 66, 71, 77, 80, 85].includes(now.weather_code)
  const intensity = heavy ? 1 : light ? 0.32 : 0.64
  return { kind, landscape, position, day, palette, intensity }
}

export function paint(canvas, weather, theme) {
  const { now } = weather
  const { kind, landscape, position, day, palette, intensity } = sceneFor(weather, theme)
  const storm = kind === 'storm'
  const snow = kind === 'snow'
  const amount = Math.max(0, Math.min(100, now.cloud_cover ?? (kind === 'clear' ? 0 : 50))) / 100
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

  function cloud(x, y, w, h, fill) {
    c.save()
    c.translate(x, y)
    c.scale(w / 320, h / 100)
    c.beginPath()
    c.moveTo(-160, 0)
    c.bezierCurveTo(-146, -12, -121, -9, -108, -13)
    c.bezierCurveTo(-108, -39, -78, -56, -50, -47)
    c.bezierCurveTo(-43, -112, 33, -119, 52, -65)
    c.bezierCurveTo(86, -71, 103, -51, 102, -27)
    c.quadraticCurveTo(130, -29, 136, -9)
    c.lineTo(160, 0)
    c.fillStyle = fill
    c.fill()
    c.restore()
  }

  function openSky() {
    if (day) {
      disc(sunX, sunY, 54, '#fff2c849')
      disc(sunX, sunY, 44, wash(0, sunY - 44, 0, sunY + 44, '#fff1a9', '#ffb544'))
    } else {
      for (let i = 0; i < 110; i++) disc(400 + random() * 800, random() * 175, random() + 0.3, '#fff8de9c')
      c.save()
      c.beginPath()
      c.arc(848, 77, 36, 0, Math.PI * 2)
      c.clip()
      disc(848, 77, 36, '#f8eed6')
      disc(836, 67, 34, skyWash)
      c.restore()
    }
    const white = day ? '#fff9e7' : '#8596ad'
    if (kind === 'clear') {
      for (const [x,y,w] of [[550,100,145], [665,47,100], [1030,60,165], [1150,80,90]]) {
        cloud(x, y, w, 3 + 22 * amount, white + '73')
        rect(x-w/4, y+4, w/2, 1, white + '99')
      }
    } else {
      const big = kind === 'partly'
      const size = (big ? 1 : 0.52) * (0.85 + 0.35 * amount)
      for (const [x, y, w, h] of [[560, 105, 370, 67], [714, 136, 270, 56],
        [1060, 96, 390, 95], [1210, 138, 256, 76], [890, 115, 207, 41]]) {
        cloud(x, y, size*w, size*h, white)
        cloud(x+12, y, size*w*0.84, size*h*0.62, day ? '#d7e1de9c' : '#435b76a6')
        rect(x - w*0.28, y+4, w*0.48, 2, white + '99')
      }
    }
  }

  // Overlapping cloud decks hang lower as the cover increases.
  function cloudDeck() {
    const low = 38 + 36 * amount
    for (let i = 0; i < 3; i++) {
      const y = low - i * 37
      const g = wash(0, y - 76, 0, y + 46, sky, [far, middle, sky][i])
      c.beginPath()
      c.moveTo(340, top)
      c.lineTo(340, y)
      let x = 340
      while (x < 1300) {
        const w = 65 + 140 * random()
        const bottom = y + 34 * random()
        c.bezierCurveTo(x + 0.18*w, bottom + 35, x + w * 0.8, bottom + 20, x+w, bottom - 8)
        x += w
      }
      c.lineTo(x, top)
      c.fillStyle = g
      c.fill()
    }
  }

  function mist(y, depth, strength) {
    const veil = wash(0, y - depth, 0, y + depth, light + '00', light + '00')
    veil.addColorStop(0.55, light)
    c.globalAlpha = strength
    rect(left, y-depth, 1200-left, depth * 2, veil)
    c.globalAlpha = 1
  }

  function lookout() {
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

    if (day) {
      for (const [x, y, w] of [[650,74,10], [682,85,7], [696,65,6], [628,94,5]]) {
        shape([[x-w,y-4], [x-4,y-3], [x,y], [x+3,y-4], [x+w,y-6]], ink, 1.8)
      }
    }
  }

  function meadow() {
    ridge([[left,225],[590,156],[770,199],[930,162],[1070,196],[1200,147]], far, 326, 0.65)
    forest([[left,254],[608,218],[815,235],[1010,204],[1200,243]], middle, 12)
    ridge([[left,226],[612,203],[830,250],[1030,216],[1200,205]], slope, 330, 0.2)
    // Three turbines on the ridge, with hand-tapered blades.
    for (const [x,y,s,turn] of [[734,233,0.53,8],[835,246,0.75,40],[1005,224,1.1,19]]) {
      c.save()
      c.translate(x, y)
      c.scale(s, s)
      const paint = day ? '#faf6de' : '#a9bbc5'
      shape([[-6,0],[-2,-107],[3,-107],[7,0]], paint)
      shape([[2,-107],[7,0],[2,0]], middle)
      c.translate(0, -107)
      c.rotate(turn * Math.PI/180)
      for (let i = 0; i < 3; i++) {
        shape([[-2,0],[-6,-24],[-1,-83],[2,-84],[3,-24],[1,0]], paint)
        shape([[2,-84],[3,-24],[1,0],[0,-28]], middle)
        c.rotate(Math.PI * 2/3)
      }
      disc(0, 0, 5, wood)
      disc(-1, -1, 4, paint)
      c.restore()
    }
    ridge([[left,195],[630,237],[841,248],[1055,277],[1200,248]], day ? '#cdaf62' : middle, 330, 0.2)
    ridge([[left,289],[744,272],[995,244],[1200,193]], wood, 330, 0.28)
    for (let i = 0; i < 340; i++) {
      const x = 545 + random() * 670
      const y = 320 - random() * (38 + Math.max(0, x-750) * 0.15)
      shape([[x,y],[x-5,y-9*random()]], day ? '#cabc7561' : '#75948480', 1.5)
      if (i % 3 === 0) disc(x-4, y-5, 0.6 + 1.7 * random(), day ? '#ffdf88' : '#89a7a0')
    }
    forest([[left,255],[610,294],[820,330],[1020,310],[1200,282]], ink, 8)
  }

  function valley() {
    ridge([[left,120],[612,136],[778,195],[890,115],[947,148],[1080,98],[1200,124]], far, 324, 1.2)
    mist(128, 56, 0.68)
    forest([[left,186],[522,122],[681,171],[829,225],[1000,172],[1200,140]], middle, 14)
    mist(197, 61, 0.48)
    forest([[left,261],[560,222],[836,258],[1001,200],[1200,167]], slope, 24)
    mist(234, 42, 0.35)
    forest([[left,218],[588,193],[721,252],[928,300],[1200,227]], wood, 23)
    // Cable car crossing the valley beneath the low cloud ceiling.
    const cableY = x => 177 - 0.13 * (x - 840) - 0.00033 * (x - 840) ** 2
    const cable = Array.from({length: 86}, (_, i) => [350 + i*10, cableY(350 + i*10)])
    shape(cable, ink, 1.8)
    for (const [x,s] of [[642,0.45], [928,1]]) {
      c.save()
      c.translate(x, cableY(x))
      c.scale(s,s)
      shape([[-10,2],[10,-2]], ink, 5)
      shape([[0,0],[0,21]], ink, 3)
      rect(-18, 19, 36, 5, ink)
      shape([[-24,23],[24,23],[27,51],[18,65],[-18,65],[-27,51]], day ? '#bb5635' : '#9c5038')
      for (const dx of [-21,-6,9]) rect(dx, 27, 12, 19, day ? ink : '#ffdc92')
      rect(-22, 49, 44, 2, light)
      rect(-16, 64, 32, 3, ink)
      c.restore()
    }
    forest([[left,248],[634,298],[821,334],[1060,255],[1200,219]], ink, 32)
    for (const [x,h] of [[1030,73],[1106,115],[1135,92],[1186,157],[571,107],[629,71]]) pine(x, 302, h, ink)
  }

  function bridge() {
    const dense = now.visibility == null ? 0.6 : Math.max(0.25, 1 - now.visibility / 1800)
    ridge([[left,178],[637,139],[791,176],[938,120],[1200,176]], far, 325, 0.7)
    mist(158, 116, 0.86)
    forest([[left,210],[517,154],[714,223],[851,227],[1047,183],[1200,132]], middle, 14)
    rect(left, 237, 1200-left, 92, wash(0,237,0,320,light,lake))
    mist(206, 94, 0.63 + 0.3*dense)
    const iron = day ? '#995c49' : '#594453'
    const deck = x => 193 + (x-636)*0.066
    for (const [x,y,w] of [[677,117,14],[998,53,30]]) {
      rect(x-w/2, y, w, 253-y, iron)
      rect(x-w/2, y, w*0.23, 250-y, ink + '78')
      for (let i = 0; i < 4; i++) rect(x-w*0.24, y+w*0.75+i*w*1.13, w*0.48,w*0.9, far)
      rect(x-w*0.67, y-3, w*1.34, 5, iron)
      disc(x, y-6, 2.5, '#ff9c54')
    }
    for (const [x1,y1,x2,y2,sag] of [[457,156,677,117,38],[677,117,998,53,90],[998,53,1210,202,40]]) {
      const wire = []
      for (let i = 0; i <= 20; i++) {
        const t = i / 20
        const x = x1 + t*(x2-x1), y = y1 + t*(y2-y1) + 4*sag*t*(1-t)
        wire.push([x,y])
        shape([[x,y],[x,deck(x)]], iron, 1)
      }
      shape(wire, iron, 3)
    }
    shape([[436,deck(436)],[1200,deck(1200)]], iron, 9)
    mist(230, 69, 0.65 + dense*0.32)
    mist(151, 53, 0.35 + dense*0.35)
    forest([[left,251],[525,208],[650,261],[840,305],[1075,253],[1200,211]], wood, 22)
    mist(277, 46, 0.75)
    forest([[left,260],[611,293],[805,343],[1010,302],[1200,253]], ink, 34)
    for (const [x,h] of [[1082,85],[1156,141],[1182,109],[579,103]]) pine(x, 316, h, ink)
  }

  function coast() {
    if (storm) {
      const flash = c.createRadialGradient(810,96,4,810,96,126)
      flash.addColorStop(0, '#e8e5ff83')
      flash.addColorStop(1, '#efeaff00')
      rect(680,-34,260,260,flash)
      const bolt = [[848,21],[802,61],[811,69],[763,116],[794,106],[745,177],[814,95],[782,102],[825,66],[816,60]]
      shape(bolt, '#fffcff')
      shape([[804,64],[769,74],[753,93],[734,98],[705,133]], '#f6f5ff', 1.8)
      shape([[798,101],[816,132],[806,140],[819,158]], '#f6f5ff', 1.5)
    }
    ridge([[left,210],[541,148],[620,189],[750,203],[916,188],[1025,213],[1200,160]], far, 232, 0.8)
    ridge([[left,199],[582,177],[685,213],[866,225],[1052,200],[1200,173]], middle, 233, 0.7)
    rect(left,215,1200-left,114,wash(0,215,0,320,lake,ink))
    for (let i=0; i<185; i++) {
      const x = 428 + random()*805, y = 217 + random()*108
      const h = (y - 200) / 16 * random() * (storm ? 1.8 : 1)
      shape([[x,y],[x+16,y-h],[x+26,y-h*0.4],[x+48,y]], i%4 ? middle+'9c' : light+'ab')
    }
    // A fixed beacon and bands of light over the sea.
    const white = day ? '#e7e8dc' : '#acb8c7'
    const red = day ? '#b8533b' : '#8c493a'
    const beam = wash(604,0,1030,0,'#ffe1a000',day && !storm ? '#ffe3a067' : '#ffe7a7cb')
    shape([[1021,100],[604,139],[604,217],[1021,111]],beam)
    shape([[1010,124],[1046,124],[1060,235],[996,235]],white)
    shape([[1006,153],[1050,153],[1054,183],[1002,183]],red)
    shape([[1031,124],[1046,124],[1060,235],[1037,235]],ink+'62')
    rect(1003,115,50,9,ink)
    rect(1013,93,30,22,ink)
    rect(1016,96,24,16,'#ffda84')
    disc(1028,104,7,'#fff6c1')
    rect(1027,72,2,12,ink)
    shape([[1007,94],[1028,80],[1049,94]],red)
    for (const y of [133,164,197]) rect(1024,y,7,11,ink)
    rect(1050,195,69,31,white)
    shape([[1044,196],[1060,177],[1111,177],[1128,196]],red)
    for (const x of [1065,1092]) rect(x,204,10,13,ink)
    ridge([[left,342],[730,328],[894,262],[934,256],[984,214],[1084,225],[1200,196]],wood,331,1.25)
    ridge([[left,356],[754,331],[914,290],[1016,229],[1102,263],[1200,204]],ink,330,1.5)
    for (const [x,y] of [[662,295],[798,263],[602,249],[877,241]]) {
      shape([[x,y],[x+14,y-9],[x+28,y-16],[x+52,y]],wood)
      rect(x-12,y,76,2,light+'99')
    }
  }

  function alpine() {
    const frost = day ? '#f3f8fd' : '#a6bfdf'
    const cap = snow ? frost : far
    ridge([[left,124],[558,85],[628,128],[734,53],[800,103],[887,64],[1003,179],[1123,83],[1200,148]],middle,331,1.4)
    shape([[604,164],[734,53],[820,154],[715,123]],slope)
    shape([[734,53],[810,137],[763,111],[747,113],[721,88],[703,117],[694,104],[637,134]],cap)
    shape([[887,64],[984,164],[923,125],[895,128],[872,89],[830,142],[795,144]],cap)
    mist(146,79,0.54)
    forest([[left,211],[535,141],[768,218],[934,168],[1120,151],[1200,129]],wood,34)
    ridge([[left,197],[701,215],[922,245],[1200,189]],snow ? light : middle,330,0.3)
    // Warm light from a timber cabin, with snow on the roof and branches.
    rect(934,181,140,59,ink)
    rect(1027,124,16,57,ink)
    shape([[906,186],[954,131],[1043,131],[1089,186]],wood)
    shape([[914,189],[954,133],[994,189]],ink)
    for (let i=0;i<7;i++) rect(938,187+7*i,130,2,slope+'8c')
    for (const x of [946,997,1034]) {
      rect(x,194,18,21,'#ffc56d')
      rect(x+8,194,2,21,ink)
      rect(x,203,18,2,ink)
    }
    shape([[906,181],[950,126],[1047,126],[1093,181],[991,181],[954,143],[914,188]],cap)
    if (snow) rect(1023,120,24,6,frost)
    ridge([[left,238],[719,268],[951,229],[1200,259]],snow ? lake : slope,331,0.3)
    ridge([[left,284],[737,239],[972,289],[1200,224]],snow ? frost : wood,332,0.28)
    for (const [x,y,h] of [[592,268,141],[665,266,95],[842,260,91],[886,251,128],
      [1114,264,141],[1171,266,211],[1202,292,154],[786,319,92],[578,336,150]]) {
      pine(x,y,h,ink)
      if (snow) {
        for(let i=1;i<7;i++) {
          const a = y-h + i*h*0.119, w = h*(0.035 + 0.017*i)
          shape([[x-w,a+9],[x,a-h*0.12],[x+w,a+8],[x+2,a-3]],frost)
        }
      }
    }
    ridge([[left,296],[641,326],[964,298],[1199,257]],snow ? lake : ink,334,0.25)
  }

  function precipitation() {
    const wind = Math.min(1, (now.wind_speed_10m || 0) / 50)
    const slant = (0.09 + wind*0.65) * Math.sin((now.wind_direction_10m ?? 90)*Math.PI/180)
    const hail = [96,99].includes(now.weather_code)
    const count = (snow ? 630 : 880) * intensity
    for (let i = 0; i < count; i++) {
      const x = 368 + random()*864, y = -18 + random()*350
      const size = 0.25 + random() ** 2
      c.globalAlpha = snow ? 0.55 + size*0.33 : 0.21 + size*0.32
      if (snow || (hail && i%4 === 0)) {
        disc(x, y, size * (hail ? 1.7 : 2.55), '#ffffff')
      } else {
        const len = (kind === 'drizzle' ? 9 : 23) * size
        shape([[x,y],[x-slant*len,y+len]], '#e8f2ff', 0.6+size)
      }
    }
    c.globalAlpha = 1
  }

  const sunX = 650 + position * 335
  const sunY = 171 - 94 * Math.sin(position * Math.PI)
  const skyWash = wash(0, Math.max(top, -220), 0, 220, sky, horizon)
  rect(left, top, 1200 - left, 320 - top, skyWash)
  if (landscape === 'lookout' || landscape === 'meadow') openSky()
  else if (landscape !== 'bridge' && kind !== 'unknown') cloudDeck()
  random = randomSource()
  const scenes = { lookout, meadow, valley, bridge, coast, alpine }
  scenes[landscape]()
  if (landscape === 'coast' || landscape === 'alpine') precipitation()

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
