import http from "node:http";
import path from "node:path";
import { readFile, stat } from "node:fs/promises";
import { requireCourseRoot } from "./common.mjs";
await requireCourseRoot();
const root = process.cwd();
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
};
http
  .createServer(async (request, response) => {
    try {
      if (request.method !== "GET" && request.method !== "HEAD") {
        response.writeHead(405);
        return response.end();
      }
      let url = decodeURIComponent(new URL(request.url, "http://127.0.0.1:3475").pathname);
      if (url === "/") {
        response.writeHead(302, { Location: "/docs/engineering/" });
        return response.end();
      }
      if (url.endsWith("/")) url += "index.html";
      if (
        !["/docs/engineering/", "/docs/course/", "/docs/screenshots/"].some((prefix) =>
          url.startsWith(prefix),
        )
      )
        throw Error("Outside documentation");
      const target = path.resolve(root, "." + url);
      const relative = path.relative(root, target).replaceAll("\\", "/");
      if (
        !["docs/engineering/", "docs/course/", "docs/screenshots/"].some((prefix) =>
          relative.startsWith(prefix),
        ) ||
        !types[path.extname(target)] ||
        !(await stat(target)).isFile()
      )
        throw Error("Unknown document");
      response.writeHead(200, {
        "Content-Type": types[path.extname(target)],
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      });
      response.end(request.method === "HEAD" ? undefined : await readFile(target));
    } catch {
      response.writeHead(404);
      response.end("Document not found");
    }
  })
  .listen(3475, "127.0.0.1", () =>
    console.log("DevOps handbook: http://127.0.0.1:3475/docs/engineering/"),
  );
