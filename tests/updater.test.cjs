const assert = require("node:assert/strict")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")
const { randomUUID, createHash } = require("node:crypto")
const vm = require("node:vm")
const test = require("node:test")

const name = "Расписание.js"
const loader = readFileSync(join(__dirname, "..", "install", name), "utf8")
const hour = 3600000
test("the iPhone download contains the current launcher", () => {
  const data = readFileSync(join(__dirname, "..", "install", "Расписание.scriptable"), "utf8")
  const bundle = JSON.parse(data)
  assert.equal(bundle.name, "Расписание")
  assert.equal(bundle.always_run_in_app, false)
  assert.equal(bundle.script, loader)
})

const version = label => `await Promise.resolve(); Script.setWidget("${label}")\nScript.complete()\n`
function blob(source) {
  const size = Buffer.byteLength(source)
  return {
    type: "file", path: name, encoding: "base64", size,
    sha: createHash("sha1").update("blob " + size + "\0" + source).digest("hex"),
    content: Buffer.from(source).toString("base64")
  }
}

function phone() {
  const disk = new Map()
  const files = {
    joinPath: join, documentsDirectory: () => "/documents", createDirectory() {},
    listContents: dir => [...disk.keys()].filter(p => p.startsWith(dir + "/")).map(p => p.slice(dir.length + 1)),
    fileExists: p => disk.has(p), readString: p => disk.get(p), writeString: (p, s) => disk.set(p, s),
    remove: p => disk.delete(p),
    move(from, to) { disk.set(to, disk.get(from)); disk.delete(from) }
  }
  let now = 1800000000000
  let requests = 0
  async function run(remote, runsInWidget = true, statusCode = 200) {
    let output, completed = 0
    const scope = vm.createContext({
      FileManager: { local: () => files }, UUID: { string: randomUUID }, config: { runsInWidget },
      Date: class extends Date { static now() { return now } },
      Script: { setWidget: value => { output = value }, complete: () => { completed++ } },
      Data: { fromBase64String: s => ({ toRawString: () => Buffer.from(s, "base64").toString("utf8") }) },
      ListWidget: class { addText() { return {} } addSpacer() {} },
      Alert: class { addAction() {} async presentAlert() { output = this.title } },
      Font: { boldSystemFont() {}, systemFont() {} }, URLScheme: { forRunningScript() { return "scriptable:///" } },
      console: { warn() {} },
      Request: class {
        constructor(url) {
          assert.equal(url, "https://api.github.com/repos/z1k1z/school-widget/contents/" + encodeURIComponent(name) + "?ref=main")
          this.response = { statusCode }
        }
        async loadJSON() {
          requests++
          if (remote instanceof Error) throw remote
          return await remote
        }
      }
    })
    scope.importModule = path => vm.runInContext(
      "(function(){const module={exports:{}};\n" + files.readString(path) + "\nreturn module.exports})()", scope)
    await vm.runInContext("(async()=>{\n" + loader + "\n})()", scope)
    assert.equal(completed, 1)
    return output
  }
  return { run, disk, requests: () => requests, advance: ms => { now += ms } }
}

test("first download, hourly widget checks, immediate checks in app and offline use", async () => {
  const p = phone()
  const schedule = "/documents/school-week-v1.txt"
  p.disk.set(schedule, "Вс: Рисование @12")
  assert.equal(await p.run(blob(version("первая"))), "первая")
  p.advance(hour - 1)
  assert.equal(await p.run(blob(version("вторая"))), "первая")
  assert.equal(p.requests(), 1)
  p.advance(1)
  assert.equal(await p.run(blob(version("вторая"))), "вторая")
  p.advance(1)
  assert.equal(await p.run(blob(version("третья")), false), "третья")
  p.advance(hour)
  assert.equal(await p.run(new Error("offline")), "третья")
  assert.equal([...p.disk.keys()].filter(p => p.endsWith(".js")).length, 2)
  assert.equal(p.disk.get(schedule), "Вс: Рисование @12")
})

test("bad downloads and runtime errors preserve the working schedule", async () => {
  const p = phone()
  assert.equal(await p.run(blob(version("рабочая"))), "рабочая")
  for (const [response, code] of [[{}, 403], [blob("async function ("), 200],
    [{...blob(version("обрезана")), content: "AA=="}, 200], [blob("throw new Error('render failed')"), 200]]) {
    p.advance(hour)
    assert.equal(await p.run(response, true, code), "рабочая")
  }
  assert.equal(await p.run(new Error("offline")), "рабочая")
  assert.ok([...p.disk.keys()].every(p => !p.includes("download-")))
})

test("first offline launch offers recovery and retries immediately when online", async () => {
  const p = phone()
  const widget = await p.run(new Error("offline"))
  assert.ok(widget.url && widget.refreshAfterDate)
  assert.equal(await p.run(new Error("offline"), false), "Расписание пока недоступно")
  assert.equal(await p.run(blob(version("первая"))), "первая")
})

test("late older response cannot displace the newer release; upstream can revert a release", async () => {
  const p = phone()
  let release
  const older = p.run(new Promise(resolve => { release = resolve }), false)
  p.advance(1000)
  assert.equal(await p.run(blob(version("новая")), false), "новая")
  release(blob(version("старшая загрузка")))
  assert.equal(await older, "новая")
  p.advance(hour)
  assert.equal(await p.run(blob(version("старшая загрузка"))), "старшая загрузка")
})
