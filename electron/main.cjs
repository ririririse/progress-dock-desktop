const { app, BrowserWindow, shell } = require("electron");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

let localServer;
const smokeTest = process.argv.includes("--smoke-test");

function resolvePublicFile(root, requestPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(requestPath.split("?")[0]);
  } catch {
    return null;
  }

  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return null;
  return target;
}

function startLocalServer() {
  const publicRoot = path.join(app.getAppPath(), "out");
  localServer = http.createServer((request, response) => {
    const target = resolvePublicFile(publicRoot, request.url || "/");
    if (!target) {
      response.writeHead(403).end("Forbidden");
      return;
    }

    fs.stat(target, (statError, stat) => {
      const file = !statError && stat.isDirectory() ? path.join(target, "index.html") : target;
      fs.readFile(file, (readError, content) => {
        if (readError) {
          response.writeHead(404).end("Not found");
          return;
        }
        const contentType = MIME_TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
        response.writeHead(200, {
          "Content-Type": contentType,
          "Cache-Control": path.basename(file) === "sw.js" ? "no-cache" : "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
        });
        response.end(content);
      });
    });
  });

  return new Promise((resolve, reject) => {
    localServer.once("error", reject);
    localServer.listen(0, "127.0.0.1", () => {
      const address = localServer.address();
      if (!address || typeof address === "string") {
        reject(new Error("Unable to start the local server"));
        return;
      }
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function createWindow(baseUrl) {
  const mainWindow = new BrowserWindow({
    width: 1180,
    height: 800,
    minWidth: 920,
    minHeight: 640,
    autoHideMenuBar: true,
    backgroundColor: "#f4f6fb",
    alwaysOnTop: false,
    show: !smokeTest,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(baseUrl)) {
      shell.openExternal(url);
      return { action: "deny" };
    }
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 410,
        height: 690,
        minWidth: 360,
        minHeight: 520,
        autoHideMenuBar: true,
        alwaysOnTop: false,
        backgroundColor: "#f4f6fb",
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      },
    };
  });

  mainWindow.loadURL(baseUrl);

  if (smokeTest) {
    const timeout = setTimeout(() => {
      console.error("Smoke test timed out");
      app.exit(1);
    }, 20000);
    mainWindow.webContents.once("did-finish-load", async () => {
      clearTimeout(timeout);
      const title = await mainWindow.webContents.executeJavaScript("document.title");
      if (!title.includes("进度舱")) {
        console.error(`Unexpected title: ${title}`);
        app.exit(1);
        return;
      }
      console.log(`Smoke test passed: ${title}`);
      app.quit();
    });
    mainWindow.webContents.once("did-fail-load", (_event, code, description) => {
      clearTimeout(timeout);
      console.error(`Smoke test failed: ${code} ${description}`);
      app.exit(1);
    });
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.setAppUserModelId("com.ririririse.progressdock");
  app.whenReady().then(async () => {
    const baseUrl = await startLocalServer();
    createWindow(baseUrl);
  });

  app.on("second-instance", () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && localServer) {
      const address = localServer.address();
      if (address && typeof address !== "string") createWindow(`http://127.0.0.1:${address.port}`);
    }
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("before-quit", () => {
    if (localServer) localServer.close();
  });
}
