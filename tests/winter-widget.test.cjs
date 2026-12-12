const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")
const test = require("node:test")

const script = fs.readFileSync(path.join(__dirname, "..", "Расписание.js"), "utf8")
const sample = `Звонки: 8:30-9:15, 9:30-10:15, 10:20-11:05, 11:30-12:15, 12:30-13:15, 13:30-14:15, 14:30-15:15
Пн: -, Английский
Чт: -, Музыка @Б, -, Рисование, Физика @112, Химия, Физ-ра
Пт: -, -, -, -, -, Чтение`
const schedulePath = "/local/school-week-v1.txt"

class Stack {
  children = []
  addStack() { const item = new Stack(); this.children.push(item); return item }
  addText(text) { const item = { text }; this.children.push(item); return item }
  addImage(image) { const item = { image }; this.children.push(item); return item }
  addDate(date) {
    const item = { date, applyTimerStyle() { this.style = "timer" } }
    this.children.push(item)
    return item
  }
  layoutVertically() {}
  centerAlignContent() {}
  setPadding() {}
  addSpacer() {}
}
class Canvas {
  strokes = []
  setFillColor() {}
  setStrokeColor() {}
  setLineWidth() {}
  addPath(p) { this.path = p }
  strokePath() { this.strokes.push(this.path.lines) }
  fillPath() {}
  fillEllipse() {}
  strokeEllipse() {}
  getImage() { return this }
}
class DrawingPath {
  lines = []
  move(p) { this.lines.push(p) }
  addLine(p) { this.lines.push(p) }
  addCurve() {}
  addQuadCurve() {}
  addEllipse() {}
  addRect() {}
  addRoundedRect() {}
  closeSubpath() {}
}
class Point { constructor(x, y) { this.x = x; this.y = y } }
class Size { constructor(width, height) { this.width = width; this.height = height } }

const start = new Date(2026, 11, 10, 12, 15).getTime() // Перемена перед уроком в 12:30.
async function home({ now = start, family = "small", settings = new Map(), colorInput,
  disk = new Map([[schedulePath, sample]]), edit, choice = 0, copy = false } = {}) {
  class WidgetNode extends Stack {
    addStack() { const item = new WidgetNode(); this.children.push(item); return item }
    async presentMedium() { widget = this }
  }
  let widget, copied, html
  await vm.runInNewContext("(async()=>{\n" + script + "\n})()", {
    config: { runsInWidget: colorInput === undefined && edit === undefined && !copy, widgetFamily: family },
    FileManager: { local: () => ({ documentsDirectory: () => '/local', joinPath: path.join,
      fileExists: file => disk.has(file), readString: file => disk.get(file), writeString: (file, data) => disk.set(file, data) }) },
    Pasteboard: { copyString(text) { copied = text } },
    Alert: class { addAction() {} addCancelAction() {} presentSheet() { return copy ? 5 : edit !== undefined ? 4 : 2 } presentAlert() { return Array.isArray(choice) ? choice.shift() : choice } },
    WebView: class { loadHTML(value) { html = value } present() {} evaluateJavaScript() { return edit ?? colorInput } },
    Data: { fromPNG: () => ({ toBase64String: () => "" }) }, LinearGradient: class {},
    Keychain: { contains: k => settings.has(k), get: k => settings.get(k), set: (k, v) => settings.set(k, v) },
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])) }
    },
    Color: class { constructor(hex) { this.hex = hex } }, Path: DrawingPath, Point, Size, Rect: class {},
    DrawContext: Canvas, Font: {
      boldSystemFont: size => ({size, weight: 700}), semiboldSystemFont: size => ({size, weight: 600}),
      mediumSystemFont: size => ({size, weight: 500})
    },
    SFSymbol: { named: () => ({ applyFont() {}, image: {} }) }, ListWidget: WidgetNode,
    URLScheme: { forRunningScript: () => "scriptable:///run/Schedule" },
    Script: { setWidget: w => { widget = w }, complete() {} }
  })
  if (!widget) return { copied, html }
  const panel = widget.children[0]
  const elements = []
  function visit(item) { elements.push(item); item.children?.forEach(visit) }
  visit(widget)
  return { elements, panel, widget, html }
}

test("static landscape and native countdown target the next bell in both families", async () => {
  for (const family of ["small", "medium"]) {
    const settings = new Map([["school-widget-monochrome", "1"]])
    for (const [minutes, bellMinutes] of [[0, 15], [15, 60], [60, 75]]) {
      const { elements, panel, widget } = await home({ settings, family, now: start + minutes * 60000 })
      assert.equal(panel.backgroundImage, undefined)
      assert.ok(widget.url)
      const timer = elements.find(item => item.style === "timer")
      assert.equal(+timer.date, start + bellMinutes * 60000)
      assert.ok(elements.some(item => item.image instanceof Canvas))
    }
  }
})

test("the selected row follows the bell and keeps the original lesson number after an empty slot", async () => {
  for (const [hour, minutes, number, name, room] of [[9, 0, 2, "Музыка", "Б"], [12, 15, 5, "Физика", 112]]) {
    const now = +new Date(2026, 11, 10, hour, minutes)
    const { elements } = await home({ now, family: "medium" })
    const [badge, row] = elements.filter(item => item.backgroundColor)
    assert.equal(badge.children[0].text, "УРОК " + number)
    assert.deepEqual(row.children.map(item => item.text), [String(number), name, String(room)])
    assert.ok(elements.some(item => item.text === "Каб. " + room))
  }
})

test("the next actual lesson is semibold during class and selected during the break", async () => {
  for (const [minutes, weights] of [[30, [700, 600, 500]], [75, [500, 700, 500]]]) {
    const now = +new Date(2026, 11, 10, 9, minutes)
    const {elements} = await home({now, family: "medium"})
    const subjects = elements.filter(item => item.font?.size === 11 && ["Музыка", "Рисование", "Физика"].includes(item.text))
    assert.deepEqual(subjects.map(item => item.font.weight), weights)
  }
})

test("PE hides its room and the final lesson leads home", async () => {
  const texts = async now => (await home({ now })).elements.map(item => item.text).filter(Boolean)
  const gym = await texts(+new Date(2026, 11, 10, 14, 30))
  assert.ok(gym.includes("Физ-ра") && !gym.some(text => text.startsWith("Каб.")))
  const friday = await texts(+new Date(2026, 11, 11, 14, 14))
  assert.ok(friday.includes("Домой") && friday.includes("до 14:15"))
})

test("day off replaces the entire schedule until strictly less than 24 hours before Monday's first lesson", async () => {
  const boundary = +new Date(2026, 11, 13, 9, 30)
  for (const family of ["small", "medium"]) {
    const settings = new Map([["school-widget-monochrome", family === "small" ? "1" : "0"]])
    for (const now of [+new Date(2026, 11, 11, 14, 15), boundary - 1, boundary]) {
      const {elements, panel, widget} = await home({now, family, settings})
      assert.deepEqual(elements.filter(item => item.text).map(item => item.text), ["Выходной"])
      assert.ok(!elements.some(item => item.date))
      const [title, couch] = panel.children[0].children
      assert.equal(title.text, "Выходной")
      assert.ok(couch.image instanceof Canvas && couch.image.strokes.length > 0)
      assert.ok(widget.url && widget.refreshAfterDate > now)
      if (now >= boundary - 1) assert.equal(+widget.refreshAfterDate, boundary + 1000)
    }
    const {elements} = await home({now: boundary + 1, family, settings})
    assert.ok(elements.some(item => item.text === "Пн 09:30"))
    assert.ok(elements.some(item => item.text === "Английский"))
    assert.equal(+elements.find(item => item.style === "timer").date, boundary + 24 * 3600000)
  }
})

test("only valid palette choices exit monochrome; dark accents are brightened without changing the saved HEX", async () => {
  const mono = "school-widget-monochrome"
  const color = "school-widget-accent-v1"
  const settings = new Map([[mono, "1"], [color, "#123456"]])
  const invalid = await home({ settings, colorInput: "oops" })
  assert.equal(settings.get(mono), "1")
  assert.equal(settings.get(color), "#123456")
  assert.equal(invalid.elements.find(item => item.backgroundColor).backgroundColor.hex, "#FFFFFF")
  const valid = await home({ settings, colorInput: "000000" })
  assert.equal(settings.get(mono), "0")
  assert.equal(settings.get(color), "#000000")
  const badge = valid.elements.find(item => item.backgroundColor)
  assert.notEqual(badge.backgroundColor.hex, "#000000")
  assert.notEqual(badge.backgroundColor.hex, "#FFFFFF")
})

test("empty install, paste, restart, copy, edit and round trip on a different phone", async () => {
  const disk = new Map()
  const setup = await home({disk})
  assert.ok(setup.widget.url && setup.elements.some(item => item.text?.includes("добавить уроки")))
  assert.equal(disk.size, 0)
  const edit = "Звонки: 9:00–9:45, 10:00-10:45\nВоскресенье: —, Керамика @зал Б"
  const {html} = await home({disk, edit})
  new vm.Script(html.match(/<script>([\s\S]*)<\/script>/)[1])
  const result = await home({disk, now: +new Date(2026, 11, 12, 12)})
  assert.ok(result.elements.some(item => item.text === "Вс 10:00"))
  assert.ok(result.elements.some(item => item.text === "Каб. зал Б"))
  await home({disk, edit: "Сб: Вокал"})
  const {copied} = await home({disk, copy: true})
  assert.equal(copied, "Звонки: 09:00-09:45, 10:00-10:45\nСб: Вокал")
  const other = new Map()
  await home({disk: other, edit: copied})
  assert.deepEqual(other, disk)
})

test("invalid input never overwrites existing data, even when choosing the first action then cancelling", async () => {
  const disk = new Map([[schedulePath, sample]])
  for (const edit of ["Пн: -", "Пн: А,,Б", "Вт: Б @", "Вт: А\nВторник: Б", "День: А", "Пн: А\nЗвонки: 9:00-9:00",
    "Пн: А, Б\nЗвонки: 8:00-9:00", "Пн: А\nЗвонки: 8:00-9:00, 8:45-9:45", "Пн: А\nЗвонки: 20:00-24:00"]) {
    const choice = [0, -1]
    await home({disk, edit, choice})
    assert.equal(choice.length, 0)
    assert.equal(disk.get(schedulePath), sample)
  }
  await home({disk, edit: "Пт: ИЗО", choice: -1})
  assert.equal(disk.get(schedulePath), sample)
})
