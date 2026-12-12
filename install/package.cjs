const fs = require("node:fs")
const path = require("node:path")

const name = "Расписание"
const script = fs.readFileSync(path.join(__dirname, name + ".js"), "utf8")
const bundle = {
  name,
  icon: { color: "red", glyph: "graduation-cap" },
  always_run_in_app: false,
  share_sheet_inputs: [],
  script
}
fs.writeFileSync(path.join(__dirname, name + ".scriptable"), JSON.stringify(bundle, null, 2) + "\n")
