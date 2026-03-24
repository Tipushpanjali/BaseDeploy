const express = require("express");
const multer = require("multer");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
const AdmZip = require("adm-zip");

const app = express();
app.use(cors());
app.use(express.json());

// Track multiple running processes by port
const runningProcesses = {};
let portCounter = 3000;

// Ensure folders exist
if (!fs.existsSync("projects")) fs.mkdirSync("projects");
if (!fs.existsSync("uploads")) fs.mkdirSync("uploads");

const upload = multer({ dest: "uploads/" });

// ─── Helpers ────────────────────────────────────────────────────────────────

function findFile(dir, filename) {
  const entries = fs.readdirSync(dir);
  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    if (fs.lstatSync(fullPath).isDirectory()) {
      const found = findFile(fullPath, filename);
      if (found) return found;
    } else if (entry === filename) {
      return fullPath;
    }
  }
  return null;
}

function findProjectRoot(dir) {
  // if this folder has package.json → THIS is root
  if (fs.existsSync(path.join(dir, "package.json"))) {
    return dir;
  }

  const entries = fs.readdirSync(dir);

  for (const entry of entries) {
    const fullPath = path.join(dir, entry);

    if (fs.lstatSync(fullPath).isDirectory()) {
      const found = findProjectRoot(fullPath);
      if (found) return found;
    }
  }

  return null;
}

function getNextPort() {
  portCounter += 1;
  return portCounter;
}

// Cross-platform spawn: use "sh" on Unix, "cmd" on Windows
function spawnProcess(command, cwd) {
  const isWin = process.platform === "win32";
  if (isWin) {
    return spawn("cmd", ["/c", command], { cwd, shell: true });
  } else {
    return spawn("sh", ["-c", command], { cwd });
  }
}

// Wait until the port is accepting connections (max ~15s)
function waitForPort(port, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const net = require("net");
    const deadline = Date.now() + timeout;

    function tryConnect() {
      const sock = new net.Socket();
      sock.setTimeout(500);
      sock
        .on("connect", () => { sock.destroy(); resolve(); })
        .on("error", () => {
          sock.destroy();
          if (Date.now() > deadline) reject(new Error("Timed out waiting for port " + port));
          else setTimeout(tryConnect, 500);
        })
        .on("timeout", () => {
          sock.destroy();
          if (Date.now() > deadline) reject(new Error("Timed out waiting for port " + port));
          else setTimeout(tryConnect, 500);
        })
        .connect(port, "127.0.0.1");
    }

    tryConnect();
  });
}

// ─── Detect project type and build command ───────────────────────────────────

function detectProject(projectRoot, port) {
  const packageJsonPath = path.join(projectRoot, "package.json");

  // ✅ STEP 1: ALWAYS CHECK package.json FIRST
  if (fs.existsSync(packageJsonPath)) {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf-8"));

    const deps = {
      ...(pkg.dependencies || {}),
      ...(pkg.devDependencies || {}),
    };

    const scripts = pkg.scripts || {};

    console.log("📦 Detected package.json");

    // 🟣 NEXT JS
    if (deps.next) {
      console.log("🟣 Next.js detected");
      return {
        type: "nextjs",
        command: `npm install && npx next dev -p ${port}`,
        url: `http://localhost:${port}`,
      };
    }

    // 🟢 VITE (React, Vue, etc.)
    if (deps.vite || scripts.dev) {
      console.log("🟢 Vite/React detected");
      return {
        type: "vite",
        command: `npm install && npm run dev -- --port ${port}`,
        url: `http://localhost:${port}`,
      };
    }

    // 🔵 CREATE REACT APP
    if (deps["react-scripts"]) {
      console.log("🔵 Create React App detected");
      return {
        type: "cra",
        command: `npm install && set PORT=${port} && npm start`,
        url: `http://localhost:${port}`,
      };
    }

    // 🟡 NODE APP
    if (scripts.start) {
      console.log("🟡 Node app detected");
      return {
        type: "node",
        command: `npm install && set PORT=${port} && npm start`,
        url: `http://localhost:${port}`,
      };
    }

    // 🟠 FALLBACK
    const entryFile = ["server.js", "index.js", "app.js"].find((f) =>
      fs.existsSync(path.join(projectRoot, f))
    );

    if (entryFile) {
      console.log("🟠 Node fallback:", entryFile);
      return {
        type: "node-fallback",
        command: `npm install && node ${entryFile}`,
        url: `http://localhost:${port}`,
      };
    }
  }

  // ✅ STEP 2: ONLY NOW CHECK STATIC HTML
  const htmlFile = findFile(projectRoot, "index.html");

  if (htmlFile) {
    const staticRoot = path.dirname(htmlFile);
    console.log("🔵 Static HTML detected at:", staticRoot);

    return {
      type: "static",
      staticRoot,
    };
  }

  // ❌ UNKNOWN
  console.log("❌ Unknown project type");
  return null;
}

// ─── Routes ─────────────────────────────────────────────────────────────────

app.post("/upload", upload.single("project"), async (req, res) => {
  console.log("🔥 Upload received");

  if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });

  const zipPath = req.file.path;
  const extractPath = path.join(__dirname, "projects", Date.now().toString());
  fs.mkdirSync(extractPath, { recursive: true });

  try {
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(extractPath, true);
  } catch (err) {
    return res.status(400).json({ success: false, message: "Failed to extract ZIP: " + err.message });
  } finally {
    fs.rmSync(zipPath, { force: true }); // clean up upload
  }

  let projectRoot = findProjectRoot(extractPath) || extractPath;
  console.log("📁 Project root:", projectRoot);

  const port = getNextPort();
  const detected = detectProject(projectRoot, port);

  if (!detected) {
    return res.status(400).json({ success: false, message: "Unknown project type. No package.json or index.html found." });
  }

  // ── Static: serve immediately ──────────────────────────────────────────
  if (detected.type === "static") {
    const routePath = `/static-${port}`;
    const staticDir = detected.staticRoot;

    // Redirect bare path to trailing slash so relative asset paths resolve
    app.get(routePath, (_req, _res) => _res.redirect(301, routePath + "/"));

    // Serve static files with index.html fallback (handles SPA routing too)
    app.use(routePath + "/", express.static(staticDir, { index: "index.html" }));
    app.use(routePath + "/", (_req, _res) => {
      _res.sendFile(path.join(staticDir, "index.html"));
    });

    const url = `http://localhost:5000${routePath}/`;
    console.log("Static site ready at", url, "from", staticDir);
    return res.json({ success: true, type: "static", url });
  }

  // ── Node/React: spawn process ──────────────────────────────────────────
  const env = { ...process.env, ...(detected.env || {}) };
  const child = spawnProcess(detected.command, projectRoot);
  child.env = env;
  runningProcesses[port] = child;

  child.stdout.on("data", (d) => process.stdout.write(`[${port}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${port}] ${d}`));
  child.on("exit", (code) => {
    console.log(`[${port}] Process exited with code ${code}`);
    delete runningProcesses[port];
  });

  // Wait for the app to be ready before returning the URL
  try {
    await waitForPort(port);
    return res.json({ success: true, type: detected.type, url: detected.url, port });
  } catch {
    // App didn't start in time — still return URL, it may just be slow
    return res.json({
      success: true,
      type: detected.type,
      url: detected.url,
      port,
      warning: "App may still be starting up — try the URL in a few seconds.",
    });
  }
});

// Stop a specific port, or the last one if not specified
app.get("/stop", (req, res) => {
  const port = parseInt(req.query.port) || portCounter;
  const proc = runningProcesses[port];

  if (proc) {
    proc.kill();
    delete runningProcesses[port];
    return res.json({ success: true, message: `Stopped process on port ${port}` });
  }

  // Kill all if no port given and nothing matched
  const ports = Object.keys(runningProcesses);
  if (ports.length) {
    ports.forEach((p) => { runningProcesses[p].kill(); delete runningProcesses[p]; });
    return res.json({ success: true, message: `Stopped all ${ports.length} process(es)` });
  }

  res.json({ success: false, message: "No running processes" });
});

// Health check
app.get("/status", (req, res) => {
  res.json({ running: Object.keys(runningProcesses).map(Number) });
});

app.listen(5000, () => console.log("🟢 Deployer server running on http://localhost:5000"));