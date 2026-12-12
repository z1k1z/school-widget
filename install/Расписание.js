// Variables used by Scriptable.
// icon-color: red; icon-glyph: graduation-cap;

// Постоянная точка входа для обоих размеров виджета. Обновляется только его код из main.
const fileName = "Расписание.js"
const sourceURL = "https://api.github.com/repos/z1k1z/school-widget/contents/" + encodeURIComponent(fileName) + "?ref=main"
const files = FileManager.local()
const folder = files.joinPath(files.documentsDirectory(), "school-widget-updates")
const checked = files.joinPath(folder, "last-check")
if (!files.fileExists(folder)) files.createDirectory(folder, true)

function versions() {
  return files.listContents(folder)
    .filter(name => /^\d{13}-[0-9a-f]{40}\.js$/.test(name))
    .sort().reverse()
}

async function checkForUpdate(installed) {
  const started = Date.now()
  const age = files.fileExists(checked) ? started - Number(files.readString(checked)) : Infinity
  if (config.runsInWidget && installed.length && age >= 0 && age < 3600000) return
  files.writeString(checked, String(started))

  const request = new Request(sourceURL)
  request.timeoutInterval = 5
  const blob = await request.loadJSON()
  if (request.response.statusCode !== 200 || blob.type !== "file" || blob.path !== fileName ||
      blob.encoding !== "base64" || !/^[0-9a-f]{40}$/.test(blob.sha) || !blob.content) {
    throw new Error("GitHub не вернул файл расписания")
  }
  if (installed.length && installed[0].endsWith("-" + blob.sha + ".js")) return
  const encoded = blob.content.replace(/\s/g, "")
  const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0
  if (!Number.isSafeInteger(blob.size) || blob.size <= 0 ||
      encoded.length * 3 / 4 - padding !== blob.size) {
    throw new Error("Неполная загрузка расписания")
  }
  const bytes = Data.fromBase64String(encoded)
  const source = bytes && bytes.toRawString("UTF-8")
  if (!source || !source.trim()) throw new Error("Пустая версия расписания")

  const path = files.joinPath(folder, started + "-" + blob.sha + ".js")
  const temporary = files.joinPath(folder, "download-" + UUID.string() + ".js")
  try {
    // У автономного сценария Script.complete() завершает файл. При импорте запуск завершает загрузчик.
    const body = source.replace(/\nScript\.complete\(\);?\s*$/, "\n")
    files.writeString(temporary, "module.exports = async function () {\n" + body + "\n}\n")
    // importModule разбирает весь JS, но код виджета выполнится только при вызове функции.
    importModule(temporary)
    if (!files.fileExists(path)) files.move(temporary, path)
  } finally {
    if (files.fileExists(temporary)) files.remove(temporary)
  }
}

async function start() {
  try {
    await checkForUpdate(versions())
  } catch (error) {
    console.warn("Проверка обновлений: " + error)
  }
  const available = versions()
  for (const [index, name] of available.entries()) {
    const path = files.joinPath(folder, name)
    let run
    try {
      run = importModule(path)
    } catch (error) {
      console.warn("Не удалось прочитать " + name + ": " + error)
      if (files.fileExists(path)) files.remove(path)
      continue
    }
    try {
      await run()
    } catch (error) {
      console.warn("Не удалось запустить " + name + ": " + error)
      continue
    }
    // Сохраняем рабочую версию и одну предыдущую. Новые параллельные загрузки сюда не попадают.
    for (const old of available.slice(index + 2)) {
      const path = files.joinPath(folder, old)
      if (files.fileExists(path)) files.remove(path)
    }
    return
  }
  const message = "Запустите сценарий в Scriptable с интернетом, чтобы загрузить код виджета."
  if (config.runsInWidget) {
    const widget = new ListWidget()
    widget.addText("Расписание").font = Font.boldSystemFont(15)
    widget.addSpacer(4)
    widget.addText(message).font = Font.systemFont(12)
    widget.url = URLScheme.forRunningScript()
    widget.refreshAfterDate = new Date(Date.now() + 15 * 60000)
    Script.setWidget(widget)
  } else {
    const alert = new Alert()
    alert.title = "Расписание пока недоступно"
    alert.message = message
    alert.addAction("Закрыть")
    await alert.presentAlert()
  }
}

await start()
Script.complete()
