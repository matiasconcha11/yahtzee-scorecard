import "./build.mjs";
import { build } from "esbuild";
import { mkdir, writeFile, rm } from "node:fs/promises";
const root = ".vercel/output";
await rm(root, { recursive: true, force: true });
const target = root + "/functions/table.func";
await mkdir(target, { recursive: true });
await build({
  entryPoints: ["src/vercel-entry.js"],
  outfile: target + "/index.mjs",
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  minify: true,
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
  }),
);
await writeFile(
  root + "/config.json",
  JSON.stringify({
    version: 3,
    routes: [{ src: "/(.*)", dest: "/table?__route=/$1" }],
  }),
);
console.log("Built Vercel Node.js app");
