// Stock photos for clearly labelled demonstration listings only.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const groups = {
  home: [1643383,106399,323780,1396122,280229,1457842,1571460,209296,2102587,1080721,259588,1438832],
  commercial: [1170412,260928,380769,162568,325229,534220,2226458,37347],
  plot: [68147,158607,56872,167684,460621,1105016],
  agricultural: [16970062,24781984,27203467,35974789,36832365,18200028]
};
const dir = path.resolve(__dirname, "../demo-photos");
fs.mkdirSync(dir, { recursive: true });
for (const [kind, ids] of Object.entries(groups)) {
  for (const id of ids) {
    const file = path.join(dir, kind + "-" + id + ".jpg");
    if (fs.existsSync(file) && fs.statSync(file).size > 1000) continue;
    try {
      execFileSync("curl.exe", ["-fLsS", "--max-time", "20", "-o", file,
        "https://images.pexels.com/photos/" + id + "/pexels-photo-" + id + ".jpeg?auto=compress&cs=tinysrgb&w=1200"], {stdio: "pipe"});
    } catch (_) { console.log("Unavailable", kind, id); continue; }
    const bytes = fs.readFileSync(file);
    if (bytes[0] !== 255 || bytes[1] !== 216) throw Error("Invalid JPEG " + id);
    console.log(kind, id, bytes.length);
  }
}
