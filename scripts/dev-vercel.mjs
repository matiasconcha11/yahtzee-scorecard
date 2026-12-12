import http from "node:http";
process.env.VERCEL_ENV = "development";
const { default: handler } = await import("../src/vercel-entry.js");
const index = process.argv.indexOf("--port");
const port = Number(process.argv[index + 1]);
if (index < 0 || !port)
  throw Error("Pass the registered preview port with --port");
http
  .createServer(handler)
  .listen(port, "127.0.0.1", () =>
    console.log(`Vercel app preview is ready on 127.0.0.1:${port}`),
  );
