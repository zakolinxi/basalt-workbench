import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ["scripts/fixtures/sidebar.tsx"],
  bundle: true,
  minify: true,
  write: false,
  outdir: "out",
  format: "esm",
  jsx: "automatic",
  loader: { ".woff2": "dataurl" },
  define: { "process.env.NODE_ENV": '"production"' },
});
const css = outputFiles.find((f) => f.path.endsWith(".css")).text,
  js = outputFiles.find((f) => f.path.endsWith(".js")).text;
const dir = resolve(root, "preview");
await mkdir(dir, { recursive: true });
const target = resolve(dir, "sidebar.html");
await writeFile(
  target,
  `<!doctype html><html lang="zh-CN" data-theme="dark"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'none'"><title>Basalt · 侧边栏预览</title><style>${css}</style><div id="root"></div><script type="module">${js.replace(/<\/script/gi, "<\\/script")}</script></html>`,
);
console.log(target);
