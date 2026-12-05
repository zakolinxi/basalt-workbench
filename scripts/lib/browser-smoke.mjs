// Windows/Chromium interaction test. Runs only a local fixture: no Tauri, keys or provider network calls.
import { build } from "esbuild";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const browser =
  process.env.CHROMIUM_PATH ||
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

export async function smoke(
  contents,
  name,
  screenshots,
  detailQuery = "effort",
  fixtureQuery = "",
  external = [],
) {
  const bundle = await build({
    absWorkingDir: root,
    external,
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents,
    },
    bundle: true,
    format: "esm",
    write: false,
    outdir: "out",
    jsx: "automatic",
    loader: { ".woff2": "dataurl", ".ttf": "dataurl" },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const js = bundle.outputFiles.find((f) => f.path.endsWith(".js")).contents;
  const css = bundle.outputFiles.find((f) => f.path.endsWith(".css")).contents;
  const server = createServer((request, response) => {
    const path = new URL(request.url, "http://localhost");
    if (path.pathname === "/preview" && path.searchParams.has("mobile")) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(
        `<!doctype html><style>body{margin:0;overflow:hidden}iframe{width:390px;height:844px;border:0;display:block}</style><iframe src="/fixture${path.searchParams.get("fixture") ? `?${path.searchParams.get("fixture")}` : ""}"></iframe>`,
      );
    } else if (path.pathname === "/test") {
      const mobile = path.searchParams.has("mobile");
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(
        `<!doctype html><div id="result">WAIT</div><iframe style="border:0;width:${mobile ? 390 : 1200}px;height:${mobile ? 740 : 820}px" src="/fixture?test"></iframe><script>onmessage=e=>{if(e.origin===location.origin)document.querySelector('#result').textContent=e.data}</script>`,
      );
    } else if (
      path.pathname === "/bundle.js" ||
      path.pathname === "/bundle.css"
    ) {
      const script = path.pathname.endsWith(".js");
      response.setHeader(
        "Content-Type",
        script ? "text/javascript" : "text/css",
      );
      response.end(script ? js : css);
    } else {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(
        '<!doctype html><html lang="zh-CN"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/bundle.css"><div id="root"></div><script type="module" src="/bundle.js"></script></html>',
      );
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function run(args) {
    try {
      return await promisify(execFile)(
        browser,
        [
          "--headless=new",
          "--disable-gpu",
          "--disable-extensions",
          "--no-first-run",
          "--disable-background-networking",
          ...args,
        ],
        { windowsHide: true, maxBuffer: 4e6, timeout: 30000 },
      );
    } catch (error) {
      if (error.stderr) console.error(String(error.stderr).slice(-5000));
      throw error;
    }
  }
  try {
    for (const mobile of [false, true]) {
      const { stdout } = await run([
        "--virtual-time-budget=9000",
        "--dump-dom",
        `${base}/test${mobile ? "?mobile" : ""}`,
      ]);
      const result = stdout.match(/<div id="result">(.*?)<\/div>/)?.[1];
      console.log(name + " UI:", result);
      if (!result?.startsWith("PASS")) throw Error(name + " smoke test failed");
      if (process.argv.includes("--screenshots")) {
        await run([
          `--window-size=${mobile ? "390,844" : "1280,880"}`,
          "--force-device-scale-factor=1",
          "--virtual-time-budget=1500",
          `--screenshot=${resolve(root, "docs/screenshots", screenshots[Number(mobile)])}`,
          `${base}/${mobile ? `preview?mobile${fixtureQuery ? `&fixture=${fixtureQuery}` : ""}` : `fixture${fixtureQuery ? `?${fixtureQuery}` : ""}`}`,
        ]);
        if (!mobile && screenshots[2]) {
          await run([
            "--window-size=1280,880",
            "--force-device-scale-factor=1",
            "--virtual-time-budget=1500",
            `--screenshot=${resolve(root, "docs/screenshots", screenshots[2])}`,
            `${base}/fixture${fixtureQuery ? `?${fixtureQuery}&detail=${detailQuery}` : `?${encodeURIComponent(detailQuery)}`}`,
          ]);
        }
      }
    }
  } finally {
    server.close();
  }
}
