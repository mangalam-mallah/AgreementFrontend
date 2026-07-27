import React, { useState, useRef, useCallback, useEffect } from "react";

const API_BASE = "http://127.0.0.1:5000";

const FIELD_LABELS = [
  ["buyer_name", "Buyer name"],
  ["seller_name", "Seller name"],
  ["buyer_pan", "Buyer PAN"],
  ["seller_pan", "Seller PAN"],
  ["agreement_date", "Agreement date"],
  ["tds", "TDS amount"],
  ["total_interest", "Total interest"],
  ["stamp_duty", "Stamp duty"],
  ["property_address", "Property address"],
];

const STAGES = [
  { at: 0, label: "Queued for review" },
  { at: 15, label: "Reading pages 5 to 8" },
  { at: 40, label: "Reading pages 20 to 21" },
  { at: 65, label: "Reading pages 24 to 26" },
  { at: 88, label: "Drafting the register" },
];

export default function AgreementExtractor() {
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | uploading | processing | done | error
  const [progress, setProgress] = useState(0);
  const [stageLabel, setStageLabel] = useState(STAGES[0].label);
  const [jobId, setJobId] = useState(null);
  const [data, setData] = useState(null);
  const [excelName, setExcelName] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const inputRef = useRef(null);
  const pollRef = useRef(null);
  const progressRef = useRef(null);
  const startRef = useRef(null);

  const reset = useCallback(() => {
    setFile(null);
    setStatus("idle");
    setProgress(0);
    setStageLabel(STAGES[0].label);
    setJobId(null);
    setData(null);
    setExcelName(null);
    setErrorMsg("");
    if (pollRef.current) clearInterval(pollRef.current);
    if (progressRef.current) clearInterval(progressRef.current);
  }, []);

  const validateAndSetFile = useCallback((f) => {
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setErrorMsg("Only PDF files are accepted.");
      setStatus("error");
      return;
    }
    setErrorMsg("");
    setFile(f);
    setStatus("idle");
  }, []);

  const onDrop = useCallback(
    (e) => {
      e.preventDefault();
      setDragActive(false);
      const f = e.dataTransfer.files?.[0];
      validateAndSetFile(f);
    },
    [validateAndSetFile]
  );

  const onDragOver = useCallback((e) => {
    e.preventDefault();
    setDragActive(true);
  }, []);

  const onDragLeave = useCallback((e) => {
    e.preventDefault();
    setDragActive(false);
  }, []);

  const onPick = useCallback(
    (e) => {
      const f = e.target.files?.[0];
      validateAndSetFile(f);
    },
    [validateAndSetFile]
  );

  // Simulated, time-based progress that eases toward 95% while we wait on the server.
  const startFakeProgress = useCallback(() => {
    startRef.current = Date.now();
    setProgress(2);
    setStageLabel(STAGES[0].label);
    progressRef.current = setInterval(() => {
      const elapsed = (Date.now() - startRef.current) / 1000;
      // Asymptotic curve: fast at first, slows near the top, never reaches 96 on its own.
      const target = 96 * (1 - Math.exp(-elapsed / 45));
      setProgress((p) => Math.max(p, Math.min(target, 96)));
      const stage = [...STAGES].reverse().find((s) => target >= s.at);
      if (stage) setStageLabel(stage.label);
    }, 600);
  }, []);

  const stopFakeProgress = useCallback(() => {
    if (progressRef.current) clearInterval(progressRef.current);
  }, []);

  const pollStatus = useCallback((id) => {
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/status/${id}`);
        if (!res.ok) throw new Error("Could not reach the server.");
        const json = await res.json();

        if (json.status === "done") {
          clearInterval(pollRef.current);
          stopFakeProgress();
          setProgress(100);
          setStageLabel("Register complete");
          setData(json.data || null);
          setExcelName(json.excel_name || "agreement_extracted.xlsx");
          setTimeout(() => setStatus("done"), 350);
        } else if (json.status === "error") {
          clearInterval(pollRef.current);
          stopFakeProgress();
          setErrorMsg(json.error || "Extraction failed on the server.");
          setStatus("error");
        }
        // "queued" / "processing" -> keep polling, fake progress keeps moving
      } catch (err) {
        clearInterval(pollRef.current);
        stopFakeProgress();
        setErrorMsg(err.message || "Lost connection to the server.");
        setStatus("error");
      }
    }, 3000);
  }, [stopFakeProgress]);

  const upload = useCallback(async () => {
    if (!file) return;
    setErrorMsg("");
    setStatus("uploading");
    setProgress(1);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_BASE}/extract`, { method: "POST", body: form });
      const json = await res.json();

      if (!res.ok) {
        setErrorMsg(json.error || "Upload was rejected.");
        setStatus("error");
        return;
      }

      setJobId(json.job_id);
      setStatus("processing");
      startFakeProgress();
      pollStatus(json.job_id);
    } catch (err) {
      setErrorMsg("Could not reach the server. Is it running on port 5000?");
      setStatus("error");
    }
  }, [file, startFakeProgress, pollStatus]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (progressRef.current) clearInterval(progressRef.current);
    };
  }, []);

  const download = useCallback(() => {
    if (!jobId) return;
    const a = document.createElement("a");
    a.href = `${API_BASE}/download/${jobId}`;
    a.download = excelName || "agreement_extracted.xlsx";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, [jobId, excelName]);

  const isBusy = status === "uploading" || status === "processing";

  return (
    <div style={styles.page}>
      <div style={styles.sheet}>
        <Header />

        <div style={styles.body}>
          {status !== "done" && (
            <UploadZone
              file={file}
              dragActive={dragActive}
              isBusy={isBusy}
              status={status}
              progress={progress}
              stageLabel={stageLabel}
              errorMsg={errorMsg}
              onDrop={onDrop}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onPick={onPick}
              inputRef={inputRef}
              onBrowse={() => inputRef.current?.click()}
              onUpload={upload}
              onClear={reset}
            />
          )}

          {status === "done" && (
            <ResultPanel data={data} excelName={excelName} onDownload={download} onReset={reset} />
          )}
        </div>

        <Footer />
      </div>
    </div>
  );
}

function Header() {
  return (
    <div style={styles.header}>
      <div style={styles.sealRow}>
        <div style={styles.seal}>
          <i className="ti ti-stamp" style={{ fontSize: 18 }} aria-hidden="true" />
        </div>
        <div>
          <p style={styles.eyebrow}>Maharashtra registrar &middot; document intake</p>
          <h1 style={styles.title}>Agreement register</h1>
        </div>
      </div>
      <p style={styles.subtitle}>
        Submit a house agreement and receive a completed register of buyer, seller, tax and
        property particulars.
      </p>
    </div>
  );
}

function UploadZone({
  file,
  dragActive,
  isBusy,
  status,
  progress,
  stageLabel,
  errorMsg,
  onDrop,
  onDragOver,
  onDragLeave,
  onPick,
  inputRef,
  onBrowse,
  onUpload,
  onClear,
}) {
  return (
    <div>
      <div
        onDrop={!isBusy ? onDrop : undefined}
        onDragOver={!isBusy ? onDragOver : undefined}
        onDragLeave={!isBusy ? onDragLeave : undefined}
        style={{
          ...styles.dropzone,
          ...(dragActive ? styles.dropzoneActive : {}),
          ...(isBusy ? styles.dropzoneBusy : {}),
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          onChange={onPick}
          style={{ display: "none" }}
          disabled={isBusy}
        />

        {!isBusy && !file && (
          <div style={styles.dropInner}>
            <div style={styles.slot} aria-hidden="true">
              <i className="ti ti-file-type-pdf" style={{ fontSize: 26 }} />
            </div>
            <p style={styles.dropTitle}>Place the agreement here</p>
            <p style={styles.dropHint}>PDF only, up to 100 pages</p>
            <button type="button" style={styles.browseBtn} onClick={onBrowse}>
              Browse for file
            </button>
          </div>
        )}

        {!isBusy && file && (
          <div style={styles.dropInner}>
            <div style={styles.fileChip}>
              <i className="ti ti-file-type-pdf" style={{ fontSize: 20, color: "var(--color-text-danger)" }} aria-hidden="true" />
              <div style={{ textAlign: "left" }}>
                <p style={styles.fileName}>{file.name}</p>
                <p style={styles.fileSize}>{(file.size / 1024 / 1024).toFixed(2)} MB</p>
              </div>
              <button type="button" aria-label="Remove file" style={styles.removeBtn} onClick={onClear}>
                <i className="ti ti-x" style={{ fontSize: 16 }} aria-hidden="true" />
              </button>
            </div>
            <button type="button" style={styles.primaryBtn} onClick={onUpload}>
              Begin extraction
              <i className="ti ti-arrow-right" style={{ fontSize: 16 }} aria-hidden="true" />
            </button>
          </div>
        )}

        {isBusy && <ScanningLoader progress={progress} stageLabel={stageLabel} fileName={file?.name} />}
      </div>

      {status === "error" && errorMsg && (
        <div style={styles.errorBox}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 16 }} aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
      {status === "error" && errorMsg && (
        <div style={styles.errorBox}>
          <i className="ti ti-alert-triangle" style={{ fontSize: 16 }} aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}
      <PrivacyNote/>
    </div>
  );
}

function ScanningLoader({ progress, stageLabel, fileName }) {
  const pct = Math.round(progress);
  return (
    <div style={styles.dropInner}>
      <div style={styles.scanCard} aria-hidden="true">
        <div style={styles.scanPage}>
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} style={{ ...styles.scanLine, width: i === 6 ? "55%" : "85%" }} />
          ))}
          <div style={{ ...styles.scanSweep, top: `${Math.min(pct, 97)}%` }} />
        </div>
      </div>

      <p style={styles.dropTitle}>Reading {fileName ? truncate(fileName, 28) : "the document"}</p>
      <p style={styles.dropHint}>{stageLabel}</p>

      <div style={styles.progressTrack} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div style={{ ...styles.progressFill, width: `${pct}%` }} />
      </div>
      <p style={styles.progressPct}>{pct}%</p>
    </div>
  );
}

function PrivacyNote() {
  return (
    <div style={styles.privacyWrap}>
      <i className="ti ti-lock" style={{ fontSize: 16, color: "var(--color-text-tertiary)" }} aria-hidden="true" />
      <div>
        <p style={styles.privacyTitle}>Processed locally, not stored remotely</p>
        <p style={styles.privacyText}>
          The PDF is sent only to your own backend on this machine, read once to extract the
          fields above, then deleted. Nothing is uploaded to a third party or kept after the
          Excel file is generated.
        </p>
      </div>
    </div>
  );
}
function ResultPanel({ data, excelName, onDownload, onReset }) {
  return (
    <div>
      <div style={styles.doneBanner}>
        <div style={styles.doneIcon} aria-hidden="true">
          <i className="ti ti-check" style={{ fontSize: 18 }} />
        </div>
        <div>
          <p style={styles.doneTitle}>Register complete</p>
          <p style={styles.doneSub}>{excelName || "agreement_extracted.xlsx"}</p>
        </div>
        <button type="button" style={styles.downloadBtn} onClick={onDownload}>
          <i className="ti ti-download" style={{ fontSize: 16 }} aria-hidden="true" />
          Download Excel
        </button>
      </div>

      <div style={styles.registerCard}>
        <table style={styles.table}>
          <tbody>
            {FIELD_LABELS.map(([key, label], i) => (
              <tr key={key} style={i % 2 === 1 ? styles.trAlt : undefined}>
                <td style={styles.tdLabel}>{label}</td>
                <td style={styles.tdValue}>
                  {data && data[key] && data[key] !== "Not Found" ? (
                    data[key]
                  ) : (
                    <span style={styles.notFound}>Not found</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button type="button" style={styles.linkBtn} onClick={onReset}>
        <i className="ti ti-refresh" style={{ fontSize: 14 }} aria-hidden="true" />
        Process another agreement
      </button>
    </div>
  );
}

function Footer() {
  return (
    <div style={styles.footer}>
      <span>Local extraction only &middot; no document leaves this machine</span>
    </div>
  );
}

function truncate(s, n) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

const styles = {
  page: {
    display: "flex",
    justifyContent: "center",
    padding: "0",
    fontFamily: "var(--font-sans)",
  },
  sheet: {
    width: "100%",
    maxWidth: 640,
    background: "var(--color-background-primary)",
    border: "0.5px solid var(--color-border-tertiary)",
    borderRadius: "var(--border-radius-lg)",
    overflow: "hidden",
  },
  header: {
    padding: "1.75rem 1.75rem 1.25rem",
    borderBottom: "0.5px solid var(--color-border-tertiary)",
  },
  sealRow: {
    display: "flex",
    alignItems: "center",
    gap: 14,
    marginBottom: 10,
  },
  seal: {
    width: 38,
    height: 38,
    minWidth: 38,
    borderRadius: "50%",
    background: "var(--color-background-info)",
    color: "var(--color-text-info)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    margin: 0,
    fontSize: 12,
    letterSpacing: "0.04em",
    color: "var(--color-text-tertiary)",
    textTransform: "uppercase",
  },
  title: {
    margin: "2px 0 0",
    fontFamily: "var(--font-serif)",
    fontSize: 22,
    fontWeight: 500,
    color: "var(--color-text-primary)",
  },
  subtitle: {
    margin: 0,
    fontSize: 14,
    lineHeight: 1.6,
    color: "var(--color-text-secondary)",
  },
  body: {
    padding: "1.5rem 1.75rem 1.75rem",
  },
  dropzone: {
    border: "0.5px dashed var(--color-border-secondary)",
    borderRadius: "var(--border-radius-lg)",
    padding: "2rem 1.5rem",
    background: "var(--color-background-secondary)",
    transition: "border-color 120ms ease, background 120ms ease",
    minHeight: 220,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  dropzoneActive: {
    borderColor: "var(--color-border-info)",
    background: "var(--color-background-info)",
  },
  dropzoneBusy: {
    background: "var(--color-background-secondary)",
  },
  dropInner: {
    width: "100%",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 6,
    textAlign: "center",
  },
  slot: {
    width: 56,
    height: 56,
    borderRadius: "var(--border-radius-md)",
    background: "var(--color-background-primary)",
    border: "0.5px solid var(--color-border-tertiary)",
    color: "var(--color-text-danger)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  dropTitle: {
    margin: "4px 0 0",
    fontSize: 15,
    fontWeight: 500,
    color: "var(--color-text-primary)",
  },
  dropHint: {
    margin: 0,
    fontSize: 13,
    color: "var(--color-text-tertiary)",
  },
  browseBtn: {
    marginTop: 14,
  },
  fileChip: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    background: "var(--color-background-primary)",
    border: "0.5px solid var(--color-border-tertiary)",
    borderRadius: "var(--border-radius-md)",
    padding: "10px 12px",
    width: "100%",
    maxWidth: 360,
  },
  fileName: {
    margin: 0,
    fontSize: 13,
    fontWeight: 500,
    color: "var(--color-text-primary)",
    maxWidth: 230,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  fileSize: {
    margin: 0,
    fontSize: 12,
    color: "var(--color-text-tertiary)",
  },
  removeBtn: {
    marginLeft: "auto",
    width: 26,
    height: 26,
    padding: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "50%",
  },
  primaryBtn: {
    marginTop: 16,
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    background: "var(--color-text-primary)",
    color: "var(--color-background-primary)",
    border: "0.5px solid var(--color-text-primary)",
    fontWeight: 500,
  },
  errorBox: {
    marginTop: 12,
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 13,
    color: "var(--color-text-danger)",
    background: "var(--color-background-danger)",
    border: "0.5px solid var(--color-border-danger)",
    borderRadius: "var(--border-radius-md)",
    padding: "10px 12px",
  },
  mapWrap: {
    marginTop: 20,
  },
  mapLabel: {
    margin: "0 0 8px",
    fontSize: 12,
    color: "var(--color-text-tertiary)",
    textTransform: "uppercase",
    letterSpacing: "0.04em",
  },
  mapGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    gap: 8,
  },
  mapRow: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    background: "var(--color-background-secondary)",
    borderRadius: "var(--border-radius-md)",
    padding: "8px 10px",
  },
  mapRange: {
    fontSize: 12,
    fontWeight: 500,
    color: "var(--color-text-primary)",
  },
  mapWhat: {
    fontSize: 12,
    color: "var(--color-text-tertiary)",
  },
  scanCard: {
    width: 120,
    height: 150,
    marginBottom: 10,
  },
  scanPage: {
    position: "relative",
    width: "100%",
    height: "100%",
    background: "var(--color-background-primary)",
    border: "0.5px solid var(--color-border-tertiary)",
    borderRadius: "var(--border-radius-md)",
    padding: "14px 12px",
    overflow: "hidden",
    boxSizing: "border-box",
  },
  scanLine: {
    height: 4,
    borderRadius: 2,
    background: "var(--color-border-tertiary)",
    marginBottom: 8,
  },
  scanSweep: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 2,
    background: "var(--color-text-info)",
    boxShadow: "0 0 0 1px var(--color-background-info)",
    transition: "top 600ms linear",
  },
  progressTrack: {
    width: "100%",
    maxWidth: 280,
    height: 6,
    background: "var(--color-background-primary)",
    border: "0.5px solid var(--color-border-tertiary)",
    borderRadius: 4,
    overflow: "hidden",
    marginTop: 14,
  },
  progressFill: {
    height: "100%",
    background: "var(--color-text-info)",
    transition: "width 600ms linear",
  },
  progressPct: {
    margin: "6px 0 0",
    fontSize: 12,
    fontWeight: 500,
    color: "var(--color-text-secondary)",
  },
  doneBanner: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    background: "var(--color-background-success)",
    border: "0.5px solid var(--color-border-success)",
    borderRadius: "var(--border-radius-lg)",
    padding: "12px 14px",
    marginBottom: 16,
  },
  doneIcon: {
    width: 32,
    height: 32,
    minWidth: 32,
    borderRadius: "50%",
    background: "var(--color-background-primary)",
    color: "var(--color-text-success)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  doneTitle: {
    margin: 0,
    fontSize: 14,
    fontWeight: 500,
    color: "var(--color-text-success)",
  },
  doneSub: {
    margin: 0,
    fontSize: 12,
    color: "var(--color-text-secondary)",
  },
  downloadBtn: {
    marginLeft: "auto",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    background: "var(--color-text-primary)",
    color: "var(--color-background-primary)",
    border: "0.5px solid var(--color-text-primary)",
    fontWeight: 500,
    whiteSpace: "nowrap",
  },
  registerCard: {
    background: "var(--color-background-primary)",
    border: "0.5px solid var(--color-border-tertiary)",
    borderRadius: "var(--border-radius-lg)",
    overflow: "hidden",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: 13,
  },
  trAlt: {
    background: "var(--color-background-secondary)",
  },
  tdLabel: {
    padding: "10px 14px",
    color: "var(--color-text-secondary)",
    fontWeight: 500,
    width: "38%",
    verticalAlign: "top",
  },
  tdValue: {
    padding: "10px 14px",
    color: "var(--color-text-primary)",
    verticalAlign: "top",
  },
  notFound: {
    color: "var(--color-text-tertiary)",
    fontStyle: "italic",
  },
  linkBtn: {
    marginTop: 16,
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    background: "transparent",
    border: "none",
    color: "var(--color-text-secondary)",
    fontSize: 13,
    padding: "4px 0",
  },
  footer: {
    padding: "0.9rem 1.75rem",
    borderTop: "0.5px solid var(--color-border-tertiary)",
    fontSize: 12,
    color: "var(--color-text-tertiary)",
    textAlign: "center",
  },
  privacyWrap: {
    marginTop: 20,
    display: "flex",
    alignItems: "flex-start",
    gap: 10,
    padding: "12px 14px",
    background: "var(--color-background-secondary)",
    borderRadius: "var(--border-radius-md)",
  },
  privacyTitle: {
    margin: 0,
    fontSize: 13,
    fontWeight: 500,
    color: "var(--color-text-primary)",
  },
  privacyText: {
    margin: "2px 0 0",
    fontSize: 12,
    lineHeight: 1.5,
    color: "var(--color-text-tertiary)",
  },
};
