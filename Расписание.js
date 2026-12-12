// Variables used by Scriptable.
// icon-color: red; icon-glyph: graduation-cap;

const weekdays = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"]
const defaultBells = "08:30-09:15, 09:25-10:10, 10:30-11:15, 11:35-12:20, 12:30-13:15, 13:25-14:10, 14:20-15:05, 15:15-16:00"
const storage = FileManager.local()
const schedulePath = storage.joinPath(storage.documentsDirectory(), "school-week-v1.txt")
const savedText = storage.fileExists(schedulePath) ? storage.readString(schedulePath) : ""
let week
let loadError
try {
  if (savedText) week = parseWeek(savedText).week
} catch (error) {
  loadError = error.message
}

function parseWeek(text, fallback = defaultBells) {
  const fullNames = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"]
  const rows = Array(7).fill(null)
  let times
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const split = line.indexOf(":")
    const key = line.slice(0, split).trim().toLowerCase()
    const value = line.slice(split + 1).trim()
    if (split < 0) throw new Error("Добавьте двоеточие после дня: " + line)
    if (key === "звонки") {
      if (times !== undefined) throw new Error("Две строки со звонками")
      times = value
      continue
    }
    const day = weekdays.findIndex((name, index) => name.toLowerCase() === key || fullNames[index] === key)
    if (day < 0) throw new Error("Неизвестный день: " + key)
    if (rows[day] !== null) throw new Error(weekdays[day] + ": день указан дважды")
    rows[day] = value
  }
  let previous = ""
  const bells = (times ?? fallback).split(/[,;]/).map((range, index) => {
    const match = range.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)\s*[-–—]\s*([01]?\d|2[0-3]):([0-5]\d)$/)
    if (!match || index >= 8) throw new Error("Проверьте звонок №" + (index + 1) + ". До 8 интервалов в формате 8:30-9:15.")
    const start = match[1].padStart(2, "0") + ":" + match[2]
    const end = match[3].padStart(2, "0") + ":" + match[4]
    if (start < previous || start >= end) throw new Error("Проверьте порядок и длительность звонка №" + (index + 1))
    previous = end
    return {start, end}
  })
  const week = rows.map((row, day) => {
    if (!row) return []
    const lessons = []
    row.split(/[,;]/).forEach((item, index) => {
      const slot = weekdays[day] + ", урок " + (index + 1) + ": "
      if (!bells[index]) throw new Error(slot + "нет звонка")
      if (/^[-–—]$/.test(item.trim())) return
      const parts = item.split("@").map(part => part.trim())
      if (!parts[0] || parts.length > 2 || parts[1] === "") throw new Error(slot + "введите предмет, предмет @кабинет или тире")
      lessons.push({name: parts[0], room: parts[1], number: index + 1, ...bells[index]})
    })
    return lessons
  })
  if (!week.some(day => day.length)) throw new Error("Добавьте хотя бы один урок")
  const bellText = bells.map(bell => bell.start + "-" + bell.end).join(", ")
  const lines = [1, 2, 3, 4, 5, 6, 0].filter(day => rows[day]).map(day => weekdays[day] + ": " + rows[day])
  return {week, bellText, text: ["Звонки: " + bellText, ...lines].join("\n")}
}

async function editWeek() {
  const view = new WebView()
  const template = "Пн: \nВт: \nСр: \nЧт: \nПт: \nСб: \nВс: "
  const fallback = week ? parseWeek(savedText).bellText : defaultBells
  const initial = savedText || "Звонки: " + fallback + "\n" + template
  await view.loadHTML(`<!doctype html><html lang="ru"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
  :root{color-scheme:dark}body{margin:20px auto;padding:0 16px;max-width:560px;background:#0d172c;color:white;font:16px -apple-system,system-ui,sans-serif}
  h1{font-size:26px;margin:0}p{color:#c7ced8;line-height:1.45;font-size:15px}strong,output{color:#69e6cd}
  textarea{box-sizing:border-box;width:100%;padding:14px;border:1px solid #425675;border-radius:14px;background:#142845;color:white;font:16px/1.6 -apple-system,system-ui,sans-serif}
  output{display:block;margin:10px 0;font-weight:600}output.invalid{color:#ffb598}button{background:none;border:0;padding:8px 0;color:#69e6cd;font:inherit}
  </style><h1>Моя неделя</h1><p>Вставьте всю неделю или заполните дни по одному. Предметы через запятую, кабинет после @, окно — тире.</p>
  <p><strong>Пн: Алгебра @204, —, Физика</strong></p>
  <textarea id="week" rows="12" spellcheck="false" aria-label="Расписание"></textarea>
  <output aria-live="polite"></output><button>Выделить всё для замены</button>
  <p>Проверьте звонки в первой строке. Без неё останутся прежние интервалы. Нажмите «Готово», затем подтвердите сохранение.</p>
  <script>
  const weekdays = ${JSON.stringify(weekdays)}
  const defaultBells = ${JSON.stringify(fallback)}
  ${parseWeek.toString()}
  const input = document.querySelector('textarea'), hint = document.querySelector('output')
  input.value = ${JSON.stringify(initial).replace(/</g, "\\u003c")}
  document.querySelector('button').onclick = () => { input.focus(); input.select() }
  input.oninput = () => {
    try {
      const days = parseWeek(input.value).week
      hint.textContent = 'Дней: ' + days.filter(day => day.length).length + ' · Уроков: ' + days.flat().length
      hint.className = ''
    } catch (error) { hint.className = 'invalid'; hint.textContent = error.message }
  }
  input.oninput()
  </script></html>`)
  while (true) {
    await view.present()
    const text = await view.evaluateJavaScript("document.querySelector('textarea').value", false)
    if (text === initial) return false
    const confirm = new Alert()
    let parsed
    try {
      parsed = parseWeek(text, fallback)
      confirm.title = "Сохранить неделю?"
      confirm.message = (week ? "Новая неделя заменит прежнюю.\n" : "") + parsed.text
      confirm.addAction("Сохранить")
    } catch (error) {
      confirm.title = "Расписание не сохранено"
      confirm.message = error.message
    }
    confirm.addAction("Вернуться к правкам")
    confirm.addCancelAction("Отмена")
    const choice = await confirm.presentAlert()
    if (choice < 0) return false
    if (parsed && choice === 0) {
      storage.writeString(schedulePath, parsed.text)
      week = parsed.week
      return true
    }
  }
}

function atTime(day, clock) {
  const [hours, minutes] = clock.split(":").map(Number)
  const date = new Date(day)
  date.setHours(hours, minutes, 0, 0)
  return date
}

// После последнего звонка поиск продолжается до ближайшего учебного дня.
function schedule(now) {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  for (let offset = 0; offset < 8; offset++, day.setDate(day.getDate() + 1)) {
    const lessons = week[day.getDay()]
    const index = lessons.findIndex(lesson => now < atTime(day, lesson.end))
    if (index < 0) continue
    const lesson = lessons[index]
    const start = atTime(day, lesson.start)
    const showAfter = start.getTime() - 24 * 3600000
    if (now <= showAfter) return {dayOff: true, refresh: new Date(showAfter + 1000)}
    const active = now >= start
    const refresh = active ? atTime(day, lesson.end) : start
    return { day, lessons, lesson, index, active, refresh }
  }
}

const defaultColor = "#69E6CD"
const nightSky = ["#0D172C", "#142845", "#245270"]
const monoSky = ["#131313", "#202020", "#383838"]
const settingsKey = "school-widget-accent-v1"
const monoKey = "school-widget-monochrome"
const white = new Color("#FFFFFF")
const outline = new Color("#101010", 0.9)

// Сохраняем выбранный HEX, а для мелких надписей осветляем слишком тёмный акцент.
function readableAccentHex(hex) {
  const rgb = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16))
  const linear = rgb.map(n => n <= 10 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
  if (luminance >= 0.33) return hex
  const lighter = rgb.map(n => Math.round(n * 0.38 + 255 * 0.62).toString(16).padStart(2, "0"))
  return "#" + lighter.join("")
}

function subjectName(lesson) {
  if (lesson.name === "Обществознание") return "Обществозн."
  if (lesson.name === "Русский язык") return "Русский яз."
  return lesson.name
}

function styleLabel(item, size, bold, color) {
  item.font = bold ? Font.boldSystemFont(size) : Font.mediumSystemFont(size)
  item.textColor = color
  item.lineLimit = 1
  item.minimumScaleFactor = 0.72
  return item
}

function label(stack, value, size, bold, color) {
  return styleLabel(stack.addText(value), size, bold, color)
}

function dayList(layout, {lessons, index, active}, accent, tint, gray) {
  const list = layout.addStack()
  list.layoutVertically()
  const past = new Color("#AAAAAA")
  lessons.forEach((lesson, position) => {
    const selected = position === index
    const shade = selected ? accent : position < index ? past : white
    const row = list.addStack()
    row.centerAlignContent()
    row.setPadding(selected ? 2 : 0, 5, selected ? 2 : 0, 5)
    if (selected) {
      row.backgroundColor = tint
      row.cornerRadius = 6
    }
    label(row, String(lesson.number), 10, selected, selected ? accent : gray)
    row.addSpacer(6)
    const subject = label(row, subjectName(lesson), 11, selected, shade)
    if (active && position === index + 1) subject.font = Font.semiboldSystemFont(11)
    row.addSpacer()
    if (lesson.room != null) label(row, String(lesson.room), 10, selected, shade)
    if (position < lessons.length - 1) list.addSpacer(lessons.length > 7 ? 0 : 1)
  })
}

function drawRing(fraction, accent) {
  const ctx = new DrawContext()
  ctx.size = new Size(46, 46)
  ctx.opaque = false
  ctx.respectScreenScale = true
  ctx.setLineWidth(3)
  ctx.setStrokeColor(new Color("#FFFFFF", 0.16))
  ctx.strokeEllipse(new Rect(3, 3, 40, 40))
  if (fraction > 0) {
    const path = new Path()
    const steps = Math.ceil(100 * fraction)
    for (let i = 0; i <= steps; i++) {
      const angle = -Math.PI / 2 + 2 * Math.PI * fraction * i / steps
      const point = new Point(23 + 20 * Math.cos(angle), 23 + 20 * Math.sin(angle))
      if (i === 0) path.move(point)
      else path.addLine(point)
    }
    ctx.addPath(path)
    ctx.setStrokeColor(accent)
    ctx.strokePath()
  }
  return ctx.getImage()
}

const sceneHeight = 36

function snowSurface(x) {
  return 30 - 2 * Math.sin(x / 12) - 1.4 * Math.cos(x / 7)
}

function winterScene(width, monochrome) {
  const ctx = new DrawContext()
  ctx.size = new Size(width, sceneHeight)
  ctx.opaque = false
  ctx.respectScreenScale = true
  const ink = monochrome ? white : new Color("#DEF6FF")
  const powder = new Color(monochrome ? "#FFFFFF" : "#B9E4F6", 0.54)
  const edge = new Color(monochrome ? "#292929" : "#142845", 0.86)
  function stroke(path, color, weight) {
    ctx.addPath(path)
    ctx.setStrokeColor(color)
    ctx.setLineWidth(weight)
    ctx.strokePath()
  }
  function snowyShape(path, fill = powder, border = ink) {
    ctx.addPath(path)
    ctx.setFillColor(fill)
    ctx.fillPath()
    stroke(path, edge, 2.2)
    stroke(path, border, 1)
  }
  function segment(path, x1, y1, x2, y2) {
    path.move(new Point(x1, y1))
    path.addLine(new Point(x2, y2))
  }
  // Координаты деталей отсчитываются от их точки опоры на снегу.
  const pigment = (hex, opacity = 1) => new Color(monochrome ? "#FFFFFF" : hex, opacity)
  for (let center = 0; center < width + 6; center += 8) {
    const height = 7 + 11 * Math.abs(Math.sin(center * 0.14))
    const pine = new Path()
    pine.move(new Point(center, 32 - height))
    pine.addLine(new Point(center + 6, 32))
    pine.addLine(new Point(center - 6, 32))
    pine.closeSubpath()
    ctx.addPath(pine)
    ctx.setFillColor(pigment("#9BCDE2", monochrome ? 0.08 : 0.14))
    ctx.fillPath()
  }
  const caneX = 12
  const caneY = snowSurface(caneX)
  const cane = new Path()
  cane.move(new Point(caneX - 2, caneY))
  cane.addLine(new Point(caneX + 1, caneY - 16))
  cane.addCurve(new Point(caneX + 8, caneY - 15),
    new Point(caneX + 2, caneY - 22), new Point(caneX + 10, caneY - 21))
  stroke(cane, outline, 5)
  stroke(cane, pigment("#F5EEE4", 0.62), 3.5)
  const stripes = new Path()
  for (let i = 0; i < 4; i++) {
    const sx = caneX - 1.6 + i * 0.8
    const sy = caneY - 2 - i * 4
    segment(stripes, sx - 1.2, sy - 1.1, sx + 1.5, sy + 0.6)
  }
  segment(stripes, caneX + 3.9, caneY - 20.1, caneX + 4.7, caneY - 17.7)
  stroke(stripes, pigment("#DA5863"), 1.55)

  const gx = 31
  const gy = snowSurface(gx)
  const cookie = new Path()
  // Закруглённые руки и ноги образуют единый силуэт пряничного человечка.
  const gp = (dx, dy) => new Point(gx + dx, gy + dy)
  cookie.move(gp(-2, -13))
  cookie.addCurve(gp(2, -13), gp(-10, -23), gp(10, -23))
  cookie.addQuadCurve(gp(6, -14), gp(4, -13))
  cookie.addCurve(gp(7, -10), gp(10, -16), gp(11, -11))
  cookie.addLine(gp(3.5, -8))
  cookie.addLine(gp(6, -2))
  cookie.addQuadCurve(gp(2, -1), gp(7, 1.5))
  cookie.addLine(gp(0, -4.5))
  cookie.addLine(gp(-2.5, -1))
  cookie.addQuadCurve(gp(-6, -2), gp(-7.5, 1))
  cookie.addLine(gp(-3.5, -8))
  cookie.addLine(gp(-7, -10))
  cookie.addCurve(gp(-6, -14), gp(-11, -11), gp(-10, -16))
  cookie.closeSubpath()
  snowyShape(cookie, pigment("#C88650", monochrome ? 0.29 : 0.92), pigment("#FFE0B5"))
  ctx.setFillColor(white)
  for (const [dx, dy] of [[-1.6,-17.5],[1.6,-17.5],[0,-10.5],[0,-7.8]]) {
    ctx.fillEllipse(new Rect(gx + dx - 0.7, gy + dy - 0.7, 1.4, 1.4))
  }
  const icing = new Path()
  icing.move(gp(-1.5,-15.5))
  icing.addQuadCurve(gp(1.5,-15.5), gp(0,-14))
  segment(icing, gx - 5.3, gy - 3.1, gx - 3.4, gy - 2.2)
  segment(icing, gx + 3.4, gy - 2.2, gx + 5.3, gy - 3.1)
  stroke(icing, white, 0.8)

  const x = width / 2 - 13
  const foot = snowSurface(x)
  const dome = new Path()
  dome.move(new Point(x - 18, snowSurface(x - 18)))
  dome.addCurve(new Point(x + 18, snowSurface(x + 18)),
    new Point(x - 17, foot - 25), new Point(x + 16, foot - 25))
  dome.addLine(new Point(x + 12, snowSurface(x + 12)))
  dome.addQuadCurve(new Point(x + 2, snowSurface(x + 2)), new Point(x + 7, foot - 18))
  dome.closeSubpath()
  snowyShape(dome)

  const details = new Path()
  segment(details, x - 13, foot - 12, x + 12, foot - 12)
  segment(details, x - 16, foot - 6, x + 3, foot - 6)
  segment(details, x - 3, foot - 17, x - 3, foot - 12)
  segment(details, x - 8, foot - 12, x - 8, foot - 6)

  const mx = x + 31
  const base = snowSurface(mx)
  const body = new Path()
  body.addEllipse(new Rect(mx - 7, base - 13, 14, 14))
  body.addEllipse(new Rect(mx - 4.5, base - 22, 9, 9))
  snowyShape(body)
  details.addRect(new Rect(mx - 3, base - 25.5, 6, 3.5))
  segment(details, mx - 6, base - 22, mx + 6, base - 22)
  segment(details, mx + 4, base - 18, mx + 7, base - 17)
  segment(details, mx, base - 19, mx + 0.8, base - 19)
  segment(details, mx, base - 8, mx + 1, base - 8)
  segment(details, mx, base - 4, mx + 1, base - 4)
  segment(details, mx - 6, base - 9, mx - 12, base - 14)
  segment(details, mx + 6, base - 9, mx + 11, base - 15)
  stroke(details, edge, 1.15)
  const scarf = new Path()
  segment(scarf, mx - 4, base - 13, mx + 4, base - 13)
  segment(scarf, mx + 3, base - 13, mx + 6, base - 9)
  stroke(scarf, pigment("#FF957E"), 1.6)

  const tx = width - 32
  const ty = snowSurface(tx)
  const tree = new Path()
  const boughs = [[0,-24],[4.5,-15.5],[2.5,-16],[7,-9],[4,-9.6],
    [9,-2.5],[2,-3.3],[1.6,0],[-1.6,0],[-2,-3.3],[-9,-2.5],[-4,-9.6],
    [-7,-9],[-2.5,-16],[-4.5,-15.5]]
  tree.move(new Point(tx, ty - 24))
  for (const [dx, dy] of boughs.slice(1)) tree.addLine(new Point(tx + dx, ty + dy))
  tree.closeSubpath()
  snowyShape(tree, pigment("#367465", monochrome ? 0.24 : 0.9), pigment("#D5F0DC"))
  const needles = new Path()
  for (const [dy, span] of [[-15.5,2.7],[-9.2,4.7],[-3.4,6]]) {
    needles.move(new Point(tx - span, ty + dy))
    needles.addQuadCurve(new Point(tx + span / 2, ty + dy - 0.6), new Point(tx - 1, ty + dy + 1.6))
  }
  stroke(needles, ink, 0.9)
  const star = new Path()
  segment(star, tx - 1.7, ty - 24, tx + 1.7, ty - 24)
  segment(star, tx, ty - 26, tx, ty - 22)
  stroke(star, pigment("#FFDF9F"), 1.2)

  const fx = width - 13
  const fy = snowSurface(fx)
  for (const radius of [13, 9, 6]) {
    ctx.setFillColor(pigment("#FFBF66", 0.1))
    ctx.fillEllipse(new Rect(fx - radius, fy - 8 - radius, radius * 2, radius * 2))
  }
  const lean = 1
  const fp = (dx, dy) => new Point(fx + dx, fy + dy)
  const flame = new Path()
  flame.move(fp(-4.3,-3))
  flame.addCurve(fp(-2.3,-12), fp(-7,-6), fp(-3,-8))
  flame.addQuadCurve(fp(-1,-9), fp(-1.8,-10))
  flame.addQuadCurve(fp(lean,-17), fp(1.1,-13))
  flame.addCurve(fp(3.5,-9), fp(4 + lean,-14), fp(2,-11))
  flame.addQuadCurve(fp(5,-11), fp(4.5,-9))
  flame.addQuadCurve(fp(3.4,-3), fp(7,-6))
  flame.closeSubpath()
  snowyShape(flame, pigment("#FF874D", monochrome ? 0.31 : 0.95), pigment("#FFD18C"))
  const core = new Path()
  core.move(fp(-2,-3.7))
  core.addQuadCurve(fp(0.6,-9), fp(-2,-6))
  core.addQuadCurve(fp(2.2,-3.7), fp(2.8,-6))
  core.closeSubpath()
  ctx.addPath(core)
  ctx.setFillColor(pigment("#FFF0B5"))
  ctx.fillPath()
  const logs = new Path()
  segment(logs, fx - 6, fy - 3.6, fx + 6, fy - 0.6)
  segment(logs, fx - 6, fy - 0.6, fx + 6, fy - 3.6)
  stroke(logs, edge, 3)
  stroke(logs, pigment("#D3AA83"), 1.2)

  // Несколько полупрозрачных слоёв смягчают гребень, края исчезают в фоне.
  for (let layer = 0; layer < 5; layer++) {
    const bank = new Path()
    const inset = Math.abs(layer - 2)
    for (let sx = inset; sx <= width - inset; sx += 1) {
      const edgeFade = Math.max(0, 1 - Math.min(sx, width - sx) / 10)
      const point = new Point(sx, snowSurface(sx) + (layer - 2) * 0.8 + edgeFade * 10)
      if (sx === inset) bank.move(point)
      else bank.addLine(point)
    }
    bank.addLine(new Point(width - inset, sceneHeight))
    bank.addLine(new Point(inset, sceneHeight))
    bank.closeSubpath()
    ctx.addPath(bank)
    ctx.setFillColor(pigment("#D5EAF6", 0.10))
    ctx.fillPath()
  }

  // Крупинки того же оттенка оставляют фактуру даже при системном тонировании.
  ctx.setFillColor(new Color("#FFFFFF", 0.72))
  for (let sx = 9; sx < width - 8; sx += 3) {
    const sy = snowSurface(sx) + 1.8 + (sx * 7 % 13) / 3
    ctx.fillEllipse(new Rect(sx, sy, 0.85, 0.85))
  }
  for (const [sx, sy] of [[x - 11, foot - 8], [x, foot - 15], [x - 5, foot - 3],
    [mx - 3, base - 6], [mx + 3, base - 9], [mx - 2, base - 17]]) {
    ctx.fillEllipse(new Rect(sx, sy, 1, 1))
  }
  return ctx.getImage()
}

function couchScene(accent, monochrome) {
  const ctx = new DrawContext()
  ctx.size = new Size(110, 80)
  ctx.opaque = false
  ctx.respectScreenScale = true
  const ink = new Color(monochrome ? "#232323" : "#172845")
  const fabric = new Color(monochrome ? "#999999" : "#5281B8")
  const shadow = new Color(monochrome ? "#616161" : "#335985")
  const skin = new Color(monochrome ? "#E6E6E6" : "#FFD1A8")
  function box(left, top, width, height, radius, color) {
    const path = new Path()
    path.addRoundedRect(new Rect(left, top, width, height), radius, radius)
    ctx.addPath(path)
    ctx.setFillColor(color)
    ctx.fillPath()
  }
  function dot(left, top, radius, color) {
    ctx.setFillColor(color)
    ctx.fillEllipse(new Rect(left - radius, top - radius, radius * 2, radius * 2))
  }
  function line(color, weight, ...points) {
    const path = new Path()
    path.move(new Point(...points[0]))
    for (const point of points.slice(1)) path.addLine(new Point(...point))
    ctx.addPath(path)
    ctx.setStrokeColor(color)
    ctx.setLineWidth(weight)
    ctx.strokePath()
    for (const point of points) dot(...point, weight / 2, color)
  }

  for (const left of [14, 88]) box(left, 64, 8, 11, 2, skin)
  box(10, 26, 90, 40, 10, shadow)
  for (const left of [12, 56]) box(left, 25, 42, 30, 8, fabric)
  box(6, 51, 98, 17, 7, shadow)
  box(14, 49, 82, 10, 5, fabric)
  box(15, 33, 25, 20, 7, white)

  line(ink, 11, [54, 45], [69, 32], [84, 47])
  line(ink, 11, [54, 47], [86, 47])
  line(white, 9, [86, 47], [90, 41])
  line(accent, 17, [38, 37], [54, 44])
  dot(26, 24, 13, ink)
  dot(29, 26, 11, skin)
  dot(21, 17, 7, ink)
  dot(28, 15, 6, ink)
  line(ink, 1.6, [25, 26], [27, 27], [29, 25])
  line(ink, 1.6, [33, 23], [35, 24], [37, 22])
  line(ink, 1.4, [31, 31], [34, 30])
  line(shadow, 7, [33, 42], [39, 49], [51, 46])
  line(accent, 6, [33, 41], [39, 47], [51, 44])
  dot(53, 43, 3.6, skin)
  for (const left of [3, 91]) box(left, 39, 16, 26, 7, fabric)
  line(white, 2, [46, 16], [52, 16], [46, 23], [52, 23])
  line(accent, 2.5, [59, 5], [68, 5], [59, 15], [68, 15])
  return ctx.getImage()
}

function addLandscape(panel, width, monochrome) {
  panel.addSpacer()
  const landscape = panel.addStack()
  landscape.addSpacer()
  const winter = landscape.addImage(winterScene(width, monochrome))
  winter.imageSize = new Size(width, sceneHeight)
  landscape.addSpacer()
}

function makeWidget(now, family, hex, monochrome) {
  if (!week) {
    const setup = new ListWidget()
    setup.backgroundColor = new Color(nightSky[0])
    setup.url = URLScheme.forRunningScript()
    label(setup, "Расписание", 18, true, white)
    setup.addSpacer(8)
    const hint = loadError ? "Проверьте расписание в Scriptable" : "Нажмите, чтобы добавить уроки"
    label(setup, hint, 14, false, new Color(defaultColor)).lineLimit = 3
    return setup
  }
  const state = schedule(now)
  const accentHex = monochrome ? "#FFFFFF" : readableAccentHex(hex)
  const accent = new Color(accentHex)
  const gray = new Color(monochrome ? "#D0D0D0" : "#C7CED8")
  const sky = monochrome ? monoSky : nightSky
  const w = new ListWidget()
  const gradient = new LinearGradient()
  gradient.colors = sky.map(color => new Color(color))
  gradient.locations = [0, 0.65, 1]
  w.backgroundGradient = gradient
  w.url = URLScheme.forRunningScript()
  w.setPadding(0, 0, 0, 0)
  const width = family === "small" ? 150 : 316
  const panel = w.addStack()
  panel.layoutVertically()
  panel.setPadding(7, 0, 0, 0)
  panel.addSpacer()
  const layout = panel.addStack()
  layout.centerAlignContent()
  if (state.dayOff) {
    const small = family === "small"
    w.refreshAfterDate = new Date(Math.min(+now + 30 * 60000, +state.refresh))
    layout.addSpacer()
    label(layout, "Выходной", small ? 16 : 30, true, white)
    layout.addSpacer(small ? 4 : 16)
    const couch = layout.addImage(couchScene(accent, monochrome))
    couch.imageSize = small ? new Size(55, 40) : new Size(110, 80)
    layout.addSpacer()
    addLandscape(panel, width, monochrome)
    return w
  }
  const {day, lesson, lessons, index, active} = state
  const next = lessons[index + 1]
  const remaining = Math.ceil((state.refresh - now) / 60000)
  const sameDay = day.toDateString() === now.toDateString()
  const near = sameDay && remaining <= 60
  let fraction = 0
  if (active) {
    fraction = (now - atTime(day, lesson.start)) / (state.refresh - atTime(day, lesson.start))
  } else if (index > 0) {
    const previousEnd = atTime(day, lessons[index - 1].end)
    fraction = (now - previousEnd) / (state.refresh - previousEnd)
  } else if (near) {
    fraction = 1 - (state.refresh - now) / 3600000
  }
  const inOneMinute = new Date(now)
  inOneMinute.setSeconds(60, 0)
  // iOS сама назначает момент перерисовки. Здесь задаётся ближайшее желаемое обновление.
  const leadIn = new Date(state.refresh.getTime() - 3600000)
  if (near) w.refreshAfterDate = new Date(Math.min(+inOneMinute, +state.refresh))
  else w.refreshAfterDate = new Date(Math.min(+now + 30 * 60000, +(leadIn > now ? leadIn : state.refresh)))

  layout.setPadding(0, 12, 0, 12)
  const left = layout.addStack()
  left.layoutVertically()
  if (family !== "small") left.size = new Size(132, 0)
  const top = left.addStack()
  top.centerAlignContent()
  const badge = top.addStack()
  badge.setPadding(2, 6, 2, 6)
  badge.cornerRadius = 6
  badge.backgroundColor = accent
  label(badge, "УРОК " + lesson.number, 10, true, new Color(sky[0]))
  top.addSpacer()
  const time = active ? "до " + lesson.end : sameDay ? "в " + lesson.start : weekdays[day.getDay()] + " " + lesson.start
  label(top, time, 11, true, gray)
  left.addSpacer(3)
  label(left, subjectName(lesson), 21, true, white)
  if (lesson.room != null) {
    const room = left.addStack()
    room.centerAlignContent()
    const pin = SFSymbol.named("mappin.and.ellipse")
    if (pin) {
      const icon = room.addImage(pin.image)
      icon.imageSize = new Size(12, 12)
      icon.tintColor = accent
      room.addSpacer(3)
    }
    label(room, "Каб. " + lesson.room, 12, false, gray)
  }
  left.addSpacer(4)
  const footer = left.addStack()
  footer.centerAlignContent()
  const clock = footer.addStack()
  clock.size = new Size(near ? 42 : 54, 42)
  clock.layoutVertically()
  clock.centerAlignContent()
  clock.addSpacer()
  if (near) clock.backgroundImage = drawRing(fraction, accent)
  else label(clock, "До урока", 10, false, gray)
  const timerRow = clock.addStack()
  timerRow.addSpacer()
  const timer = timerRow.addDate(state.refresh)
  timer.applyTimerStyle()
  styleLabel(timer, 10, true, white)
  timerRow.addSpacer()
  clock.addSpacer()
  footer.addSpacer(8)
  const following = footer.addStack()
  following.layoutVertically()
  const nextRoom = next?.room == null ? "" : " · " + next.room
  label(following, next ? "Далее" + nextRoom : "После урока", 10, false, gray)
  following.addSpacer(1)
  label(following, next ? subjectName(next) : "Домой", 12, true, white)
  if (family !== "small") {
    layout.addSpacer(14)
    dayList(layout, state, accent, new Color(accentHex, 0.15), gray)
  }
  addLandscape(panel, width, monochrome)
  return w
}

function storedColor() {
  const value = Keychain.contains(settingsKey) ? Keychain.get(settingsKey) : ""
  return /^#[0-9a-f]{6}$/i.test(value) ? value : defaultColor
}

async function pickColor(hex) {
  const presets = [[defaultColor, "Мята"], ["#78BEFF", "Лёд"], ["#C1A5FF", "Сирень"],
    ["#FF8CAB", "Роза"], ["#FFAE75", "Персик"], ["#FFDC78", "Мёд"]]
  const landscape = Data.fromPNG(winterScene(150, false)).toBase64String()
  const view = new WebView()
  await view.loadHTML(`<!doctype html><html lang="ru"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <style>
  :root{color-scheme:dark;--accent:${readableAccentHex(hex)}}
  body{background:#090f1d;color:white;font:16px -apple-system,system-ui,sans-serif;max-width:380px;margin:0 auto;padding:24px 20px}
  h1{font-size:26px;letter-spacing:-.7px;margin:0}p{color:#b7c4da;font-size:14px;line-height:1.45}
  .sample{position:relative;box-sizing:border-box;width:204px;height:204px;margin:28px auto 36px;padding:20px 17px;
    border-radius:36px;background:linear-gradient(${nightSky[0]},${nightSky[1]} 65%,${nightSky[2]});
    box-shadow:0 12px 35px #0005,inset 0 0 0 1px #ffffff18;font-size:14px;color:#c7ced8;overflow:hidden}
  img{position:absolute;bottom:0;left:0;width:100%}header,footer,.custom,.colors{display:flex;align-items:center;justify-content:space-between}
  header{font-weight:600}b{color:#0d172c;background:var(--accent);border-radius:8px;padding:3px 8px;font-size:13px}
  strong{display:block;color:white;font-size:28px;letter-spacing:-.7px;margin-top:5px}
  .pin{display:inline-block;width:7px;height:7px;border:2px solid var(--accent);border-radius:50% 50% 0;transform:rotate(45deg);margin:0 5px 1px 2px}
  footer{margin-top:9px;justify-content:start;gap:11px;font-size:13px}footer strong{font-size:16px;letter-spacing:0;margin:1px 0}
  time{background:radial-gradient(closest-side,#162c49 84%,transparent 87%),conic-gradient(var(--accent) 70%,#ffffff26 0);
    width:55px;line-height:55px;border-radius:50%;text-align:center;font-weight:700;color:white}
  .colors{margin:16px 0;gap:2px}button{flex:1;background:none;border:0;padding:6px 0;cursor:pointer}
  button:before{content:'';display:block;width:32px;height:32px;border-radius:50%;margin:auto;background:var(--swatch)}
  button[aria-pressed=true]:before{outline:2px solid white;outline-offset:3px}
  .custom{background:#161f31;border-radius:16px;padding:10px 14px;gap:10px}
  input{border:0;background:none;color:white}input[type=color]{width:46px;height:44px;padding:0}
  input[type=text]{width:8ch;text-align:right;font:17px ui-monospace,monospace;padding:10px 0}
  input[aria-invalid=true]{color:#ff97ac}label{flex:1;font-weight:500}
  </style><h1>Цвет виджета</h1>
  <div class="sample" aria-label="Пример оформления">
    <header><b>УРОК 4</b>до 12:20</header><strong>Геометрия</strong>
    <span class="pin"></span>Каб. 204
    <footer><time>13:30</time><div>Далее · 112<strong>Биология</strong></div></footer>
    <img alt="" src="data:image/png;base64,${landscape}">
  </div>
  <div class="colors">${presets.map(([value, name]) =>
    '<button aria-label="' + name + '" value="' + value + '" style="--swatch:' + value + '"></button>').join("")}</div>
  <div class="custom"><input aria-label="Палитра" id="picker" type="color" value="${hex}">
  <label for="code">Свой HEX</label><input id="code" type="text" value="${hex}" maxlength="7" autocapitalize="characters" spellcheck="false"></div>
  <p id="hint" aria-live="polite"></p>
  <script>
  ${readableAccentHex.toString()}
  const picker = document.getElementById("picker"), code = document.getElementById("code")
  const buttons = document.querySelectorAll("button"), hint = document.getElementById("hint")
  function sync(value, editing = false) {
    const digits = value.trim().replace(/^#/, "")
    const valid = /^[0-9a-f]{6}$/i.test(digits)
    code.setAttribute("aria-invalid", String(!valid))
    if (!valid) {
      hint.textContent = "Нужно шесть символов от 0 до 9 или от A до F. Например, ${defaultColor}."
      return
    }
    const selected = "#" + digits.toUpperCase()
    if (!editing) code.value = selected
    picker.value = selected
    const accent = readableAccentHex(selected)
    document.documentElement.style.setProperty("--accent", accent)
    buttons.forEach(button => button.setAttribute("aria-pressed", String(button.value === selected)))
    hint.textContent = (accent !== selected ? "Для контраста оттенок осветлён. " : "") + "Нажмите «Готово», чтобы применить цвет."
  }
  buttons.forEach(button => button.onclick = () => sync(button.value))
  picker.oninput = picker.onchange = () => sync(picker.value)
  code.oninput = () => sync(code.value, true)
  sync(code.value)
  </script></html>`)
  await view.present()
  const chosen = await view.evaluateJavaScript("document.getElementById('code').value.trim()", false)
  const digits = String(chosen).replace(/^#/, "")
  if (/^[0-9a-f]{6}$/i.test(digits)) {
    const value = "#" + digits.toUpperCase()
    Keychain.set(settingsKey, value)
    return value
  }
  const error = new Alert()
  error.title = "Проверь код цвета"
  error.message = "Нужно шесть цифр или букв от A до F. Сохранён предыдущий цвет."
  error.addAction("Понятно")
  await error.presentAlert()
  return null
}

let hex = storedColor()
let monochrome = Keychain.contains(monoKey) && Keychain.get(monoKey) === "1"
let family = config.widgetFamily || "medium"
if (config.runsInWidget) {
  Script.setWidget(makeWidget(new Date(), family, hex, monochrome))
} else if (!week) {
  if (await editWeek()) await makeWidget(new Date(), "medium", hex, monochrome).presentMedium()
} else {
  const menu = new Alert()
  menu.title = "Расписание"
  menu.addAction("Средний виджет")
  menu.addAction("Маленький виджет")
  menu.addAction("Изменить цвет")
  menu.addAction(monochrome ? "Включить цвет" : "Однотонный режим")
  menu.addAction("Изменить расписание")
  menu.addAction("Скопировать неделю")
  menu.addCancelAction("Закрыть")
  const choice = await menu.presentSheet()
  if (choice === 5) {
    Pasteboard.copyString(savedText)
    const notice = new Alert()
    notice.title = "Неделя и звонки скопированы"
    notice.message = "Вставьте текст в заметки или отправьте одноклассникам."
    notice.addAction("Закрыть")
    await notice.presentAlert()
  } else if (choice === 4) {
    if (await editWeek()) await makeWidget(new Date(), "medium", hex, monochrome).presentMedium()
  } else if (choice >= 0) {
    if (choice === 2) {
      const selected = await pickColor(hex)
      if (selected) {
        hex = selected
        monochrome = false
        Keychain.set(monoKey, "0")
      }
    }
    if (choice === 3) {
      monochrome = !monochrome
      Keychain.set(monoKey, monochrome ? "1" : "0")
    }
    family = choice === 1 ? "small" : "medium"
    const preview = makeWidget(new Date(), family, hex, monochrome)
    if (family === "small") await preview.presentSmall()
    else await preview.presentMedium()
  }
}
Script.complete()
