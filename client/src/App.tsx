import { useState } from "react";

const TYPE_LABELS = {
  static: "Static HTML",
  nextjs: "Next.js",
  vite: "Vite",
  cra: "Create React App",
  "npm-dev": "npm dev",
  "npm-start": "npm start",
  "node-fallback": "Node.js",
};

function Badge({ type }) {
  const colors = {
    static: "#3b82f6",
    nextjs: "#8b5cf6",
    vite: "#f59e0b",
    cra: "#06b6d4",
    "npm-dev": "#10b981",
    "npm-start": "#f97316",
    "node-fallback": "#6b7280",
  };
  return (
    <span
      style={{
        background: colors[type] || "#6b7280",
        color: "#fff",
        padding: "2px 10px",
        borderRadius: "999px",
        fontSize: "12px",
        fontWeight: 600,
        letterSpacing: "0.03em",
      }}
    >
      {TYPE_LABELS[type] || type}
    </span>
  );
}

export default function App() {
  const [file, setFile] = useState(null);
  const [url, setUrl] = useState(null);
  const [port, setPort] = useState(null);
  const [type, setType] = useState(null);
  const [status, setStatus] = useState("idle"); // idle | deploying | running | stopped | error
  const [warning, setWarning] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const isDeploying = status === "deploying";
  const isRunning = status === "running";

  const uploadProject = async () => {
    if (!file) return alert("Select a ZIP file first!");

    setStatus("deploying");
    setUrl(null);
    setPort(null);
    setType(null);
    setWarning(null);
    setErrorMsg(null);

    try {
      const formData = new FormData();
      formData.append("project", file);

      const res = await fetch("http://localhost:5000/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!data.success) {
        setStatus("error");
        setErrorMsg(data.message || "Deployment failed.");
        return;
      }

      setUrl(data.url);
      setPort(data.port || null);
      setType(data.type);
      setStatus("running");
      if (data.warning) setWarning(data.warning);
    } catch (err) {
      console.error(err);
      setStatus("error");
      setErrorMsg("Could not reach the deployer server. Is it running?");
    }
  };

  const stopProject = async () => {
    const query = port ? `?port=${port}` : "";
    await fetch(`http://localhost:5000/stop${query}`);
    setStatus("stopped");
    setUrl(null);
    setPort(null);
  };

  const statusColor = {
    idle: "#9ca3af",
    deploying: "#f59e0b",
    running: "#10b981",
    stopped: "#6b7280",
    error: "#ef4444",
  }[status];

  const statusText = {
    idle: "Ready",
    deploying: "Deploying…",
    running: "Running 🚀",
    stopped: "Stopped 🛑",
    error: "Error ❌",
  }[status];

  return (
    <div style={{ minHeight: "100vh", background: "#0f0f11", color: "#e5e7eb", fontFamily: "'JetBrains Mono', monospace, sans-serif" }}>
      {/* Google Font */}
      <style>{`@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap');`}</style>

      <div style={{ maxWidth: 800, margin: "0 auto", padding: "40px 24px" }}>
        {/* Header */}
        <div style={{ marginBottom: 36 }}>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0, letterSpacing: "-0.02em" }}>
            <span style={{ color: "#10b981" }}>▶</span> Local Deployer
          </h1>
          <p style={{ color: "#6b7280", margin: "6px 0 0", fontSize: 13 }}>
            Drag in a ZIP. We'll figure out the rest.
          </p>
        </div>

        {/* Upload card */}
        <div style={{ background: "#18181b", border: "1px solid #27272a", borderRadius: 12, padding: 24, marginBottom: 20 }}>
          <label style={{ display: "block", fontSize: 12, color: "#9ca3af", marginBottom: 8, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Project ZIP
          </label>
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            <label
              style={{
                cursor: "pointer",
                background: "#27272a",
                border: "1px dashed #3f3f46",
                borderRadius: 8,
                padding: "10px 18px",
                fontSize: 13,
                color: file ? "#10b981" : "#9ca3af",
                transition: "all 0.15s",
                flex: 1,
                minWidth: 180,
                textAlign: "center",
              }}
            >
              {file ? `📦 ${file.name}` : "Click to choose ZIP…"}
              <input
                type="file"
                accept=".zip"
                style={{ display: "none" }}
                onChange={(e) => { setFile(e.target.files[0]); setStatus("idle"); }}
              />
            </label>

            <button
              onClick={uploadProject}
              disabled={isDeploying || !file}
              style={{
                background: isDeploying ? "#1d4020" : "#10b981",
                color: "#fff",
                border: "none",
                borderRadius: 8,
                padding: "10px 22px",
                fontWeight: 700,
                fontSize: 13,
                cursor: isDeploying || !file ? "not-allowed" : "pointer",
                opacity: !file ? 0.5 : 1,
                fontFamily: "inherit",
                transition: "all 0.15s",
              }}
            >
              {isDeploying ? "Deploying…" : "Deploy ▶"}
            </button>

            <button
              onClick={stopProject}
              disabled={!isRunning}
              style={{
                background: "transparent",
                color: isRunning ? "#ef4444" : "#6b7280",
                border: `1px solid ${isRunning ? "#ef4444" : "#3f3f46"}`,
                borderRadius: 8,
                padding: "10px 18px",
                fontWeight: 600,
                fontSize: 13,
                cursor: isRunning ? "pointer" : "not-allowed",
                fontFamily: "inherit",
                transition: "all 0.15s",
              }}
            >
              Stop ■
            </button>
          </div>
        </div>

        {/* Status bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            background: "#18181b",
            border: "1px solid #27272a",
            borderRadius: 10,
            padding: "12px 18px",
            marginBottom: 20,
            flexWrap: "wrap",
          }}
        >
          <span
            style={{
              width: 8, height: 8, borderRadius: "50%",
              background: statusColor,
              boxShadow: isRunning ? `0 0 6px ${statusColor}` : "none",
              flexShrink: 0,
            }}
          />
          <span style={{ fontWeight: 600, fontSize: 13, color: statusColor }}>{statusText}</span>
          {type && <Badge type={type} />}
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              style={{ color: "#10b981", fontSize: 13, marginLeft: "auto", textDecoration: "none", wordBreak: "break-all" }}
            >
              {url} ↗
            </a>
          )}
        </div>

        {/* Warning */}
        {warning && (
          <div style={{ background: "#1c1407", border: "1px solid #78350f", borderRadius: 8, padding: "10px 16px", marginBottom: 16, fontSize: 13, color: "#fbbf24" }}>
            ⚠ {warning}
          </div>
        )}

        {/* Error */}
        {status === "error" && errorMsg && (
          <div style={{ background: "#1c0707", border: "1px solid #7f1d1d", borderRadius: 8, padding: "10px 16px", marginBottom: 16, fontSize: 13, color: "#fca5a5" }}>
            ✖ {errorMsg}
          </div>
        )}

        {/* Live preview */}
        {url && isRunning && (
          <div style={{ background: "#18181b", border: "1px solid #27272a", borderRadius: 12, overflow: "hidden" }}>
            <div style={{ padding: "10px 16px", background: "#18181b", borderBottom: "1px solid #27272a", display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 10, height: 10, background: "#ef4444", borderRadius: "50%" }} />
              <span style={{ width: 10, height: 10, background: "#f59e0b", borderRadius: "50%" }} />
              <span style={{ width: 10, height: 10, background: "#10b981", borderRadius: "50%" }} />
              <span style={{ fontSize: 12, color: "#6b7280", marginLeft: 8 }}>{url}</span>
            </div>
            <iframe
              src={url}
              title="Live Preview"
              style={{ width: "100%", height: 520, border: "none", display: "block", background: "#fff" }}
            />
          </div>
        )}
      </div>
    </div>
  );
}