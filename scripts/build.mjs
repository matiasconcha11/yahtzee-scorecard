import { build } from "esbuild";
import { readFile, mkdir, writeFile, cp } from "node:fs/promises";
await mkdir("dist/server", { recursive: true });
const client = await build({
  entryPoints: ["src/client.js"],
  bundle: true,
  write: false,
  format: "esm",
  minify: true,
});
const assets = {
  "/": [await readFile("public/index.html", "utf8"), "text/html"],
  "/app.js": [client.outputFiles[0].text, "text/javascript"],
  "/style.css": [await readFile("public/style.css", "utf8"), "text/css"],
  "/classic": [await readFile("index.html", "utf8"), "text/html"],
  "/icon.svg": [await readFile("public/icon.svg", "utf8"), "image/svg+xml"],
  "/manifest.webmanifest": [
    JSON.stringify({
      name: "Yahtzee Club",
      short_name: "Yahtzee",
      start_url: "/",
      display: "standalone",
      background_color: "#101917",
      theme_color: "#101917",
      icons: [
        {
          src: "/icon.svg",
          sizes: "any",
          type: "image/svg+xml",
          purpose: "any",
        },
      ],
    }),
    "application/manifest+json",
  ],
};
await writeFile(
  "src/assets.generated.js",
  "export default " + JSON.stringify(assets),
);
await build({
  entryPoints: ["src/worker.js"],
  outfile: "dist/server/index.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
});
await mkdir("dist/.openai", { recursive: true });
await cp(".openai/hosting.json", "dist/.openai/hosting.json");
console.log("Built Yahtzee Club Worker and browser assets");
