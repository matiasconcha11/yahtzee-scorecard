import { assets } from "./build.mjs";
import { build, transform } from "esbuild";
import { createHash } from "node:crypto";
import { mkdir, writeFile, rm } from "node:fs/promises";
const root = ".vercel/output";
await rm(root, { recursive: true, force: true });
const target = root + "/functions/table.func";
await mkdir(target, { recursive: true });
const staticRoot = root + "/static";
await mkdir(staticRoot + "/assets", { recursive: true });
for (const [path, [body]] of Object.entries(assets)) {
  if (path !== "/") await writeFile(staticRoot + path, body);
}
const fingerprint = async (name, body, extension) => {
  const hash = createHash("sha256").update(body).digest("hex").slice(0, 16);
  const path = `/assets/${name}.${hash}.${extension}`;
  await writeFile(staticRoot + path, body);
  return path;
};
const appPath = await fingerprint("app", assets["/app.js"][0], "js");
const css = await transform(
  assets["/style.css"][0] + "\n" + assets["/classic.css"][0],
  { loader: "css", minify: true },
);
const cssPath = await fingerprint("table", css.code, "css");
const html = assets["/"][0]
  .replace('src="/app.js"', `src="${appPath}"`)
  .replace(
    '<link rel="stylesheet" href="/style.css" />',
    `<link rel="stylesheet" href="${cssPath}" />`,
  )
  .replace('<link rel="stylesheet" href="/classic.css" />', "");
await writeFile(staticRoot + "/index.html", html);
await build({
  entryPoints: ["src/vercel-entry.js"],
  outfile: target + "/index.mjs",
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  minify: true,
  plugins: [
    {
      name: "cdn-assets",
      setup(b) {
        b.onLoad({ filter: /assets\.generated\.js$/ }, () => ({
          contents: "export default {};",
          loader: "js",
        }));
      },
    },
  ],
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
});
await writeFile(
  target + "/.vc-config.json",
  JSON.stringify({
    runtime: "nodejs24.x",
    handler: "index.mjs",
    launcherType: "Nodejs",
    maxDuration: 30,
    regions: ["iad1"],
  }),
);
await writeFile(
  root + "/config.json",
  JSON.stringify({
    version: 3,
    routes: [
      {
        src: "/(.*)",
        headers: {
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "same-origin",
        },
        continue: true,
      },
      {
        src: "/assets/(.*)",
        headers: { "Cache-Control": "public, max-age=31536000, immutable" },
        continue: true,
      },
      {
        src: "/(?:index\\.html|room/.*)?",
        headers: {
          "Cache-Control": "public, max-age=0, must-revalidate",
          "Content-Security-Policy":
            "default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; script-src 'self'",
        },
        continue: true,
      },
      {
        src: "/classic",
        headers: {
          "Content-Security-Policy":
            "default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; script-src 'self' 'unsafe-inline'",
        },
        continue: true,
      },
      { src: "/room/(.*)", dest: "/index.html" },
      { handle: "filesystem" },
      { src: "/api/(.*)", dest: "/table?__route=/api/$1" },
    ],
    overrides: { classic: { contentType: "text/html; charset=utf-8" } },
  }),
);
console.log("Built Vercel Node.js app");
