import {useEffect, useRef, useState} from 'react';
import {Activity, AlertTriangle, Bot, ChevronDown, Cloud, Eye, FileImage, FileText, Layers, LayoutDashboard, Leaf, MapPin, RefreshCw, Settings as SettingsIcon, ShieldAlert, ShieldCheck, Trash2, Upload, Wifi, X} from 'lucide-react';
import {API_BASE, robotIsOnline, getAgronomicAdvice, clearSession, type LiveImage, type LiveRobot} from './services/api';
import './style.css';

const nav = [
  ['Overview', LayoutDashboard],
  ['AI Disease Detection', Leaf],
  ['GPS Field Map', MapPin],
  ['Robot Monitoring', Bot],
  ['Settings', SettingsIcon],
] as const;

const when = (v?: string, fallback?: string) => {
  if (v && !isNaN(Date.parse(v))) {
    return new Date(v).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'});
  }
  if (fallback && !isNaN(Date.parse(fallback))) {
    return new Date(fallback).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'});
  }
  return 'Timestamp unavailable';
};

function generatePdfReport(images: LiveImage[]) {
  if (!images.length) return;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to open the PDF report print dialog.');
    return;
  }

  const nowStr = new Date().toLocaleString([], {dateStyle: 'full', timeStyle: 'short'});
  const completedJobs = images.filter(img => img.status === 'completed');
  const totalDetections = images.reduce((acc, img) => acc + (img.detection_count || 0), 0);
  const locationsCount = images.filter(img => img.latitude != null && img.longitude != null).length;

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>AgriBot Field Diagnostic Report - ${new Date().toISOString().slice(0, 10)}</title>
      <style>
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@600;700;800&display=swap');
        @page { size: A4; margin: 12mm; }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'DM Sans', sans-serif; color: #27342e; background: #fff; font-size: 11px; line-height: 1.5; padding: 18px; }
        .report-header { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 14px; border-bottom: 2px solid #24483d; margin-bottom: 18px; }
        .brand-title { font-family: 'Manrope', sans-serif; font-size: 22px; font-weight: 800; color: #24483d; letter-spacing: -0.5px; }
        .brand-subtitle { font-size: 10px; color: #55665c; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; margin-top: 2px; }
        .report-meta { text-align: right; font-size: 10px; color: #6d7a71; }
        .report-meta b { color: #27342e; }
        .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; background: #f6f8f5; border: 1px solid #dfe5dc; border-radius: 6px; padding: 12px 14px; }
        .summary-card b { display: block; font-size: 17px; font-family: 'Manrope', sans-serif; color: #24483d; font-weight: 800; }
        .summary-card span { font-size: 9px; color: #637367; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; }
        .section-title { font-family: 'Manrope', sans-serif; font-size: 13px; font-weight: 700; color: #24483d; margin-bottom: 12px; padding-bottom: 5px; border-bottom: 1px solid #e3e8e0; }
        .report-item { display: grid; grid-template-columns: 240px 1fr; gap: 16px; padding: 14px; margin-bottom: 16px; border: 1px solid #e1e7de; border-radius: 7px; background: #fff; page-break-inside: avoid; }
        .item-image { width: 100%; height: 210px; background: #f2f5f1; border-radius: 5px; overflow: hidden; display: flex; align-items: center; justify-content: center; border: 1px solid #dbe2d8; }
        .item-image img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
        .item-details { display: flex; flex-direction: column; gap: 6px; }
        .item-top { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #edf0eb; padding-bottom: 5px; }
        .item-id { font-family: 'Manrope', sans-serif; font-size: 13px; font-weight: 700; color: #27342e; }
        .badge { display: inline-block; font-size: 9px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; padding: 3px 7px; border-radius: 4px; }
        .badge-green { background: #eef5ee; color: #44684a; border: 1px solid #cfe0d0; }
        .badge-amber { background: #fdf6e9; color: #8a6a24; border: 1px solid #fae6be; }
        .meta-table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 4px; }
        .meta-table td { padding: 2px 0; vertical-align: top; }
        .meta-table td.label { width: 105px; color: #718076; font-weight: 600; }
        .meta-table td.val { color: #25332b; font-weight: 700; }
        .advisory-box { border-radius: 5px; padding: 9px 11px; font-size: 10px; line-height: 1.45; margin-top: 4px; }
        .advisory-box.sev-high { background: #fdf5f4; border: 1px solid #f2ceca; }
        .advisory-box.sev-medium { background: #fcf8ee; border: 1px solid #fae6be; }
        .advisory-box.sev-healthy { background: #f4f8f4; border: 1px solid #d4e2d4; }
        .advisory-title { font-family: 'Manrope', sans-serif; font-weight: 700; font-size: 11px; margin-bottom: 3px; color: #24483d; }
        .advisory-item { margin-top: 2px; }
        .advisory-item b { color: #2c3a31; }
        .advisory-item span { color: #55665b; }
        .chip-list { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
        .chip { display: inline-flex; align-items: center; gap: 5px; background: #f0f4ef; border: 1px solid #d9e2d7; border-radius: 4px; padding: 2px 6px; font-size: 9px; font-weight: 600; color: #315747; }
        .report-footer { margin-top: 25px; padding-top: 10px; border-top: 1px solid #e1e7de; display: flex; justify-content: space-between; color: #8b998e; font-size: 9px; }
        .print-btn-bar { position: fixed; bottom: 20px; right: 20px; display: flex; gap: 10px; z-index: 1000; }
        .print-btn { background: #24483d; color: #ffffff; border: 0; font-family: 'Manrope', sans-serif; font-size: 12px; font-weight: 700; padding: 10px 20px; border-radius: 6px; cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,0.25); }
        @media print { .print-btn-bar { display: none !important; } body { padding: 0; } }
      </style>
    </head>
    <body>
      <div class="print-btn-bar">
        <button class="print-btn" onclick="window.print()">Save as PDF / Print</button>
      </div>

      <header class="report-header">
        <div>
          <div class="brand-title">AgriBot Field Diagnostic Report</div>
          <div class="brand-subtitle">Automated Crop Health & Disease Diagnostic Report</div>
        </div>
        <div class="report-meta">
          <div>Report Generated: <b>${nowStr}</b></div>
          <div>Model Version: <b>YOLOv8 (best.pt)</b></div>
          <div>Platform: <b>AgriBot Local Field Monitor</b></div>
        </div>
      </header>

      <div class="summary-grid">
        <div class="summary-card"><b>${images.length}</b><span>Total Images</span></div>
        <div class="summary-card"><b>${completedJobs.length}</b><span>Completed Scans</span></div>
        <div class="summary-card"><b>${totalDetections}</b><span>Diseases Identified</span></div>
        <div class="summary-card"><b>${locationsCount}</b><span>GPS Fixes</span></div>
      </div>

      <div class="section-title">Field Diagnostic Entries</div>

      ${images.map((item, index) => {
        const topDetection = item.detections?.[0];
        const advice = getAgronomicAdvice(topDetection?.class_name);
        const imgSrc = item.annotated_image || item.image_url || '';
        const gpsStr = (item.latitude != null && item.longitude != null)
          ? item.latitude.toFixed(5) + ', ' + item.longitude.toFixed(5)
          : 'Unavailable (GPS not acquired)';

        return `
          <div class="report-item">
            <div class="item-image">
              ${imgSrc ? `<img src="${imgSrc}" alt="Crop #${index + 1}"/>` : '<span>Image Unavailable</span>'}
            </div>
            <div class="item-details">
              <div class="item-top">
                <div class="item-id">#${index + 1} — ${item.image_id}</div>
                <span class="badge ${item.status === 'completed' ? 'badge-green' : 'badge-amber'}">
                  ${item.status}
                </span>
              </div>

              <table class="meta-table">
                <tr><td class="label">Robot Identifier:</td><td class="val">${item.robot_id}</td></tr>
                <tr><td class="label">Captured Time:</td><td class="val">${item.captured_at ? new Date(item.captured_at).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'}) : 'Unavailable'}</td></tr>
                <tr><td class="label">GPS Location:</td><td class="val">${gpsStr}</td></tr>
                <tr><td class="label">Detection Count:</td><td class="val">${item.detection_count || 0} disease target(s)</td></tr>
                ${item.inference_ms ? `<tr><td class="label">Inference Speed:</td><td class="val">${item.inference_ms} ms</td></tr>` : ''}
              </table>

              ${item.detections && item.detections.length ? `
                <div class="chip-list">
                  ${item.detections.map(d => `
                    <div class="chip">
                      <strong>${d.class_name}</strong>
                      <span>${d.confidence_percent.toFixed(1)}%</span>
                      <small style="color:#718276;">[${d.box.map(n => Math.round(n)).join(', ')}]</small>
                    </div>
                  `).join('')}
                </div>
              ` : ''}

              <div class="advisory-box sev-${advice.severity}">
                <div class="advisory-title">Agronomic Advice: ${advice.condition}</div>
                <div class="advisory-item"><b>Immediate Action:</b> <span>${advice.action}</span></div>
                <div class="advisory-item"><b>Recommended Treatment:</b> <span>${advice.treatment}</span></div>
                <div class="advisory-item"><b>Canopy Prevention:</b> <span>${advice.prevention}</span></div>
              </div>
            </div>
          </div>
        `;
      }).join('')}

      <footer class="report-footer">
        <div>AgriBot Autonomous Scouting & Crop Monitoring</div>
        <div>Generated from live session data</div>
      </footer>

      <script>
        window.addEventListener('load', () => {
          setTimeout(() => { window.print(); }, 350);
        });
      </script>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(htmlContent);
  printWindow.document.close();
}

const MAP_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

export default function App() {
  const [page, setPage] = useState('Overview');
  const [images, setImages] = useState<LiveImage[]>([]);
  const [robots, setRobots] = useState<LiveRobot[]>([]);
  const [connected, setConnected] = useState(false);
  const [apiError, setApiError] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [queue, setQueue] = useState(0);
  const [manualPrediction, setManualPrediction] = useState<any>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [clearing, setClearing] = useState(false);
  const uploadInput = useRef<HTMLInputElement>(null);
  const refreshInFlight = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      if (refreshInFlight.current) return;
      refreshInFlight.current = true;
      try {
        const [imageResponse, robotResponse, healthResponse] = await Promise.all([
          fetch(`${API_BASE}/api/images`),
          fetch(`${API_BASE}/api/robots`),
          fetch(`${API_BASE}/api/health`),
        ]);
        if (!imageResponse.ok || !robotResponse.ok || !healthResponse.ok) {
          throw new Error('FastAPI backend is unavailable. Start the backend on port 8000.');
        }
        const rawImages = await imageResponse.json();
        const rawRobots = await robotResponse.json();
        if (cancelled) return;
        const mapped = (rawImages as any[]).map(
          x =>
            ({
              ...x,
              id: x.id || x.image_id,
              status: x.status,
              latitude: x.latitude ?? null,
              longitude: x.longitude ?? null,
            } as LiveImage)
        );
        setImages(mapped.slice(0, 50));
        setRobots(rawRobots);
        setConnected(true);
        setApiError('');
        setQueue(mapped.filter(x => x.status === 'pending' || x.status === 'processing').length);
      } catch (e) {
        if (!cancelled) {
          setConnected(false);
          setApiError(e instanceof Error ? e.message : 'Unable to connect to FastAPI.');
        }
      } finally {
        refreshInFlight.current = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const timeout = Number(import.meta.env.VITE_ROBOT_TIMEOUT_SECONDS) || 120;

  async function uploadImage(file?: File) {
    if (!file) return;
    setPage('AI Disease Detection');
    setUploadError('');
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch(`${API_BASE}/api/predict`, {method: 'POST', body});
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || 'Image analysis failed.');
      setManualPrediction(result);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : 'Image analysis failed. Check that backend is running.');
    } finally {
      setUploading(false);
      if (uploadInput.current) uploadInput.current.value = '';
    }
  }

  async function handleClearSession() {
    if (clearing) return;
    setClearing(true);
    try {
      await clearSession();
      setImages([]);
      setQueue(0);
      setSelectedId(null);
    } catch {
      // ignore
    } finally {
      setClearing(false);
    }
  }

  const online = robots.some(r => robotIsOnline(r, timeout));
  const latestRobot = [...robots].sort(
    (a, b) => Date.parse(b.last_heartbeat || '') - Date.parse(a.last_heartbeat || '')
  )[0];
  const latest = images[0];
  const selected = images.find(x => x.id === selectedId) || null;

  // Derive latest completed robot job for the AI page
  const latestCompletedRobotJob = images.find(x => x.source === 'robot' && x.status === 'completed' && x.annotated_image);

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brandmark">
            <Leaf size={21}/>
          </div>
          <div>
            <strong>AgriBot</strong>
            <small>FIELD MONITORING</small>
          </div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="farm-switch">
          <span className="farm-icon">
            <Leaf size={16}/>
          </span>
          <div>
            <b>Live operations</b>
            <small>Robot monitoring</small>
          </div>
          <ChevronDown size={15}/>
        </div>
        <nav>
          {nav.map(([name, Icon]) => (
            <button
              key={name}
              className={`nav-item ${page === name ? 'active' : ''}`}
              onClick={() => setPage(name)}
            >
              <Icon size={17}/>
              <span>{name}</span>
            </button>
          ))}
        </nav>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">
            AgriBot <span>/</span> <b>{page}</b>
          </div>
          <div className="top-actions">
            <span className={`connection ${connected ? 'good' : ''}`}>
              <i/>
              {connected ? 'FastAPI connected' : 'FastAPI disconnected'}
            </span>
            <button className="icon-btn" title="Connection status">
              <Wifi size={17}/>
            </button>
            <button
              className="report-button-3d"
              onClick={() => generatePdfReport(images)}
              disabled={images.length === 0}
              title="Generate and download a complete PDF field report"
            >
              <FileText size={14}/>
              <span>PDF Report</span>
            </button>
            <input
              ref={uploadInput}
              className="upload-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/bmp"
              onChange={e => uploadImage(e.target.files?.[0])}
            />
            <button
              className="upload-button"
              onClick={() => uploadInput.current?.click()}
              disabled={uploading}
              title="Upload a plant image for YOLOv8 analysis"
            >
              <Upload size={14}/>
              {uploading ? 'Analyzing...' : 'Upload image'}
            </button>
          </div>
        </header>

        <div className="content">
          <div className="page-head">
            <div>
              <div className="eyebrow">LIVE FIELD OPERATIONS</div>
              <h1>{page}</h1>
              <p>
                {page === 'Overview'
                  ? 'Current robot and image feed status.'
                  : 'Live information received from your AgriBot robot.'}
              </p>
            </div>
            <div className="head-actions">
              <span className={`tag ${online ? 'tag-green' : 'tag-amber'}`}>
                <i className={online ? 'dot-green' : 'dot-gray'}/>
                {online ? 'ROBOT ONLINE' : 'ROBOT OFFLINE'}
              </span>
            </div>
          </div>

          {apiError && <Notice text={apiError}/>}

          {page === 'Overview' && (
            <>
              <div className="stats-grid">
                <Metric
                  icon={Bot}
                  label="Robot connection"
                  value={online ? 'Online' : 'Offline'}
                  note={
                    latestRobot?.last_heartbeat
                      ? `Heartbeat ${when(latestRobot.last_heartbeat)}`
                      : 'No heartbeat received'
                  }
                />
                <Metric
                  icon={FileImage}
                  label="Images this session"
                  value={images.length}
                  note="Temporary in-memory count"
                />
                <Metric
                  icon={Activity}
                  label="Queue status"
                  value={queue ? 'Receiving' : 'Idle'}
                  note={queue ? `${queue} awaiting display` : 'No queued images'}
                />
                <Metric
                  icon={Cloud}
                  label="FastAPI"
                  value={connected ? 'Connected' : 'Disconnected'}
                  note="Local API connection state"
                />
              </div>

              <div className="overview-grid">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Latest incoming image</h2>
                      <p>Received automatically from the local FastAPI service.</p>
                    </div>
                    <span className="live-pill">
                      <i/>
                      {connected ? 'CONNECTED' : 'WAITING'}
                    </span>
                  </div>
                  {latest ? (
                    <ImageDetail image={latest}/>
                  ) : (
                    <Empty
                      icon={FileImage}
                      title="Waiting for images from AgriBot"
                      text="The latest robot image will appear here when a new image arrives from the robot."
                    />
                  )}
                </section>

                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Robot status</h2>
                      <p>Based on latest reported heartbeat.</p>
                    </div>
                  </div>
                  <StatusRow icon={Bot} label="Connection" value={online ? 'Online' : 'Robot Offline'} good={online}/>
                  <StatusRow icon={Clock3Icon} label="Last heartbeat" value={when(latestRobot?.last_heartbeat)} good={false}/>
                  <StatusRow
                    icon={MapPin}
                    label="Latest coordinates"
                    value={
                      latestRobot?.latitude != null && latestRobot.longitude != null
                        ? `${latestRobot.latitude.toFixed(5)}, ${latestRobot.longitude.toFixed(5)}`
                        : 'Unavailable'
                    }
                    good={latestRobot?.latitude != null}
                  />
                  <StatusRow
                    icon={FileImage}
                    label="Latest image"
                    value={latest ? when(latest.captured_at) : 'None received'}
                    good={!!latest}
                  />
                </section>
              </div>

              <section className="panel table-panel">
                <div className="panel-head">
                  <div>
                    <h2>Session feed</h2>
                    <p>Click any row to open the full detection detail popup.</p>
                  </div>
                  <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                    <span className="tag tag-neutral">{images.length} RECEIVED</span>
                    <button
                      className="button-3d primary-3d"
                      onClick={() => generatePdfReport(images)}
                      disabled={images.length === 0}
                      title="Download a compact PDF field report"
                    >
                      <FileText size={13}/>
                      <span>Download PDF Report</span>
                    </button>
                    {images.length > 0 && (
                      <button
                        className="button-3d secondary-3d"
                        onClick={handleClearSession}
                        disabled={clearing}
                        title="Clear in-memory session images"
                      >
                        <Trash2 size={13}/>
                        <span>{clearing ? 'Clearing...' : 'Clear session'}</span>
                      </button>
                    )}
                  </div>
                </div>
                {images.length ? (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>IMAGE ID</th>
                          <th>ROBOT</th>
                          <th>CAPTURED</th>
                          <th>GPS</th>
                          <th>DETECTIONS</th>
                          <th>RECEPTION</th>
                        </tr>
                      </thead>
                      <tbody>
                        {images.map(x => (
                          <tr key={x.id} onClick={() => setSelectedId(x.id)}>
                            <td><b>{x.image_id}</b></td>
                            <td>{x.robot_id}</td>
                            <td>{when(x.captured_at)}</td>
                            <td>
                              {x.latitude != null && x.longitude != null
                                ? `${x.latitude.toFixed(5)}, ${x.longitude.toFixed(5)}`
                                : 'Unavailable'}
                            </td>
                            <td>
                              {x.detection_count != null && x.detection_count > 0 ? (
                                <span className="tag tag-green">{x.detection_count} FOUND</span>
                              ) : x.status === 'completed' ? (
                                <span className="tag tag-neutral">0 DETECTED</span>
                              ) : (
                                <span className="tag tag-amber">{x.status.toUpperCase()}</span>
                              )}
                            </td>
                            <td>
                              <span className={`tag ${x.status === 'completed' ? 'tag-green' : 'tag-error'}`}>
                                {x.status === 'completed' ? 'Received' : 'Image unavailable'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty
                    icon={Activity}
                    title="No images received this session"
                    text="No historical records are loaded into the dashboard."
                  />
                )}
              </section>
            </>
          )}

          {page === 'AI Disease Detection' && (
            <div style={{display: 'grid', gap: 18}}>
              {/* Manual Upload Section */}
              {manualPrediction && (
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Manual test analysis</h2>
                      <p>User-uploaded sample · Tested against trained YOLOv8 weights</p>
                    </div>
                    <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                      <span className="tag tag-green">{manualPrediction.detection_count} DETECTIONS</span>
                      <button
                        className="button-3d secondary-3d"
                        onClick={() => setManualPrediction(null)}
                        title="Close manual test results"
                      >
                        <X size={13}/>
                        <span>Clear test</span>
                      </button>
                    </div>
                  </div>
                  <div className="prediction-result">
                    <div className="prediction-image">
                      <img src={manualPrediction.annotated_image} alt="YOLOv8 prediction"/>
                    </div>
                    <div className="prediction-meta">
                      <div className="setting-line"><span>Filename</span><b>{manualPrediction.filename}</b></div>
                      <div className="setting-line"><span>Inference time</span><b>{manualPrediction.inference_ms} ms</b></div>
                      <div className="setting-line"><span>Image size</span><b>{manualPrediction.image_width} × {manualPrediction.image_height}</b></div>
                      <h3>Detected classes</h3>
                      {manualPrediction.detections && manualPrediction.detections.length ? (
                        manualPrediction.detections.map((d: any, i: number) => (
                          <div className="detection-row" key={`${d.class_id}-${i}`}>
                            <span>
                              <b>{d.class_name}</b>
                              <small>Box: {d.box.map((n: number) => Math.round(n)).join(', ')}</small>
                            </span>
                            <strong>{d.confidence_percent.toFixed(2)}%</strong>
                          </div>
                        ))
                      ) : (
                        <p className="no-detections">The model returned no disease detections for this image.</p>
                      )}
                      {manualPrediction.detections?.[0]?.class_name && (
                        <AdvisoryCard className={manualPrediction.detections[0].class_name}/>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* Live Robot Model Stream Section */}
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Live robot model feed</h2>
                    <p>Trained YOLOv8 model · best.pt</p>
                  </div>
                  <span className={`tag ${latestCompletedRobotJob ? 'tag-green' : 'tag-neutral'}`}>
                    {latestCompletedRobotJob ? `${latestCompletedRobotJob.detection_count || 0} DETECTIONS` : 'MODEL READY'}
                  </span>
                </div>
                {uploading && (
                  <div className="pending-banner">
                    <RefreshCw size={18}/>
                    <span>Analyzing manual upload with trained model...</span>
                  </div>
                )}
                {uploadError && <Notice text={uploadError}/>}

                {latestCompletedRobotJob ? (
                  <ImageDetail image={latestCompletedRobotJob}/>
                ) : (
                  <div className="pending-banner">
                    <Leaf size={20}/>
                    <span>Robot-uploaded images are analyzed automatically as they arrive from the field.</span>
                  </div>
                )}
              </section>
            </div>
          )}

          {page === 'GPS Field Map' && (
            <MapPage
              images={images}
              robot={latestRobot}
              selected={selected}
              onSelect={(x: LiveImage) => setSelectedId(x.id)}
            />
          )}

          {page === 'Robot Monitoring' && (
            <div className="robot-grid">
              {robots.length ? (
                robots.map(r => (
                  <div className="robot-card" key={r.robot_id}>
                    <div className="robot-top">
                      <div className="robot-icon">
                        <Bot size={20}/>
                      </div>
                      <span className={`tag ${robotIsOnline(r, timeout) ? 'tag-green' : 'tag-amber'}`}>
                        {robotIsOnline(r, timeout) ? 'ONLINE' : 'OFFLINE'}
                      </span>
                    </div>
                    <h3>{r.robot_id}</h3>
                    <p>Last heartbeat · {when(r.last_heartbeat)}</p>
                    <div className="robot-meta">
                      <span>
                        <MapPin size={14}/>
                        {r.latitude != null && r.longitude != null
                          ? `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`
                          : 'Location unavailable'}
                      </span>
                      <span>
                        <FileImage size={14}/>
                        {images.filter(i => i.robot_id === r.robot_id).length} images in this session
                      </span>
                      <span>
                        <Activity size={14}/>
                        {connected ? 'FastAPI feed active' : 'Feed disconnected'}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <Empty
                  icon={Bot}
                  title="No robot status received"
                  text="Robot records appear when the device sends a heartbeat to FastAPI."
                />
              )}
            </div>
          )}

          {page === 'Settings' && (
            <div className="settings-grid">
              <section className="panel">
                <h2>Live connection</h2>
                <div className="setting-line"><span>FastAPI configuration</span><b>{connected ? 'Connected' : 'Disconnected'}</b></div>
                <div className="setting-line"><span>Local API</span><b>{connected ? 'Connected' : 'Disconnected'}</b></div>
                <div className="setting-line"><span>Robot timeout</span><b>{timeout} seconds</b></div>
                <div className="setting-line"><span>Local persistence</span><b>Disabled · session memory only</b></div>
                <div className="setting-line"><span>AI model</span><b>YOLOv8 · best.pt</b></div>
              </section>
              <section className="panel">
                <h2>Configure this installation</h2>
                <p className="setting-copy">
                  FastAPI runs locally on port 8000. The robot and laptop must be on the same Wi-Fi network. Google Maps is optional and requires a browser key.
                </p>
                <div className="warning-box">
                  <AlertTriangle size={17}/>
                  <span>Robot images are processed locally by FastAPI using the existing best.pt weights. Do not expose the backend beyond trusted networks.</span>
                </div>
              </section>
            </div>
          )}
        </div>
      </main>

      {/* Enhanced Image Modal with Annotated/Original Toggle, Detections, & Agronomic Guide */}
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelectedId(null)}>
          <div className="detail-modal" onClick={e => e.stopPropagation()}>
            <div className="modal-top-bar">
              <div>
                <span className="eyebrow">FIELD IMAGE DETAIL</span>
                <h2>{selected.image_id}</h2>
              </div>
              <button
                className="icon-btn"
                onClick={() => setSelectedId(null)}
                title="Close modal"
              >
                <X size={18}/>
              </button>
            </div>
            <ImageDetail image={selected}/>
          </div>
        </div>
      )}
    </div>
  );
}

function Clock3Icon(p: any) {
  return <span {...p}>◷</span>;
}

function Metric({icon: Icon, label, value, note}: any) {
  return (
    <div className="metric">
      <div className="metric-icon">
        <Icon size={18}/>
      </div>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
      <div className="metric-note">{note}</div>
    </div>
  );
}

function StatusRow({icon: Icon, label, value, good}: any) {
  return (
    <div className="status-row">
      <span className="status-icon">
        <Icon size={16}/>
      </span>
      <span className="status-label">{label}</span>
      <span className={`status-value ${good ? '' : 'muted'}`}>
        <i className={good ? 'dot-green' : 'dot-gray'}/>
        {value}
      </span>
    </div>
  );
}

function Empty({icon: Icon, title, text}: any) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={20}/>
      </div>
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

function Notice({text}: any) {
  return (
    <div className="notice">
      <AlertTriangle size={17}/>
      <span>{text}</span>
    </div>
  );
}

function Field({label, value}: any) {
  return (
    <div className="field">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function AdvisoryCard({className}: {className: string}) {
  const advice = getAgronomicAdvice(className);
  return (
    <div className={`advisory-box severity-${advice.severity}`}>
      <div className="advisory-header">
        <div className="advisory-title">
          {advice.severity === 'high' ? <ShieldAlert size={16}/> : <ShieldCheck size={16}/>}
          <span>{advice.condition}</span>
        </div>
        <span className={`tag ${advice.severity === 'healthy' ? 'tag-green' : advice.severity === 'high' ? 'tag-error' : 'tag-amber'}`}>
          {advice.severity.toUpperCase()}
        </span>
      </div>
      <div className="advisory-grid">
        <div className="advisory-item"><b>Immediate Action:</b> <span>{advice.action}</span></div>
        <div className="advisory-item"><b>Recommended Treatment:</b> <span>{advice.treatment}</span></div>
        <div className="advisory-item"><b>Canopy & Field Prevention:</b> <span>{advice.prevention}</span></div>
      </div>
    </div>
  );
}

function ImageDetail({image}: {image: LiveImage}) {
  const hasAnnotated = Boolean(image.annotated_image);
  const hasOriginal = Boolean(image.image_url);
  const [showAnnotated, setShowAnnotated] = useState(hasAnnotated);

  useEffect(() => {
    if (image.annotated_image) {
      setShowAnnotated(true);
    }
  }, [image.annotated_image]);

  const currentImage = (showAnnotated && image.annotated_image)
    ? image.annotated_image
    : (image.image_url || image.annotated_image);

  const topClass = image.detections?.[0]?.class_name;
  const isCompleted = image.status === 'completed';

  return (
    <div className="live-image-detail">
      <div className="modal-image-container">
        {hasAnnotated && hasOriginal && (
          <div className="modal-image-switch">
            <div className="toggle-3d-wrap">
              <button
                type="button"
                className={`toggle-3d-btn ${showAnnotated ? 'active' : ''}`}
                onClick={() => setShowAnnotated(true)}
                title="View YOLO model bounding boxes"
              >
                <Layers size={12}/> Annotated (Boxes)
              </button>
              <button
                type="button"
                className={`toggle-3d-btn ${!showAnnotated ? 'active' : ''}`}
                onClick={() => setShowAnnotated(false)}
                title="View original unannotated photo"
              >
                <Eye size={12}/> Original
              </button>
            </div>
          </div>
        )}
        {currentImage ? (
          <img src={currentImage} alt="Crop view from AgriBot"/>
        ) : (
          <div className="image-placeholder">
            <FileImage size={28}/>
            <span>
              {image.error ||
                (image.status === 'processing'
                  ? 'Processing image with YOLOv8...'
                  : 'Image pending receipt')}
            </span>
          </div>
        )}
      </div>

      {/* Agronomic Guide / Treatment Recommendation */}
      {isCompleted && topClass && (
        <AdvisoryCard className={topClass}/>
      )}

      {/* Detected Classes with confidence & bounding box */}
      {image.detections && image.detections.length > 0 && (
        <div style={{marginTop: 12}}>
          <div style={{fontSize: 10, fontWeight: 700, color: '#45544a', marginBottom: 6}}>
            DETECTED TARGETS ({image.detections.length})
          </div>
          <div className="detection-chips">
            {image.detections.map((d, i) => (
              <div className="detection-chip" key={`${d.class_id}-${i}`}>
                <b>{d.class_name}</b>
                <span>{d.confidence_percent.toFixed(1)}%</span>
                <small style={{color: '#828e85'}}>
                  [{d.box.map(n => Math.round(n)).join(', ')}]
                </small>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="detail-fields">
        <Field label="Image ID" value={image.image_id}/>
        <Field label="Robot ID" value={image.robot_id}/>
        <Field label="Captured" value={when(image.captured_at)}/>
        <Field
          label="GPS coordinates"
          value={
            image.latitude != null && image.longitude != null
              ? `${image.latitude.toFixed(5)}, ${image.longitude.toFixed(5)}`
              : 'Unavailable'
          }
        />
        <Field label="AI Analysis Status" value={image.status.toUpperCase()}/>
        <Field
          label="Inference Time"
          value={image.inference_ms != null ? `${image.inference_ms} ms` : 'N/A'}
        />
      </div>
    </div>
  );
}

function MapPage({images, robot, selected, onSelect}: any) {
  const [mapFailed, setMapFailed] = useState(false);
  const valid = images.filter((i: LiveImage) => i.latitude != null && i.longitude != null);

  useEffect(() => {
    if (!MAP_KEY) return;
    const w = window as any;
    if (w.google?.maps) {
      draw();
      return;
    }
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${MAP_KEY}`;
    script.async = true;
    script.onerror = () => setMapFailed(true);
    script.onload = () => draw();
    document.head.appendChild(script);

    function draw() {
      const w = window as any,
        el = document.getElementById('google-map');
      if (!el || !w.google?.maps) return;
      const center = valid[0]
        ? {lat: valid[0].latitude, lng: valid[0].longitude}
        : robot?.latitude != null
        ? {lat: robot.latitude, lng: robot.longitude}
        : {lat: 0, lng: 0};
      const map = new w.google.maps.Map(el, {
        center,
        zoom: valid.length || robot?.latitude != null ? 15 : 2,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: false,
      });
      valid.forEach((x: LiveImage) => {
        const marker = new w.google.maps.Marker({
          position: {lat: x.latitude, lng: x.longitude},
          map,
          title: `Image ${x.image_id}`,
          icon: {
            path: w.google.maps.SymbolPath.CIRCLE,
            scale: 7,
            fillColor: '#C47D62',
            fillOpacity: 1,
            strokeColor: '#fff',
            strokeWeight: 2,
          },
        });
        marker.addListener('click', () => onSelect(x));
      });
      if (robot?.latitude != null && robot.longitude != null) {
        new w.google.maps.Marker({
          position: {lat: robot.latitude, lng: robot.longitude},
          map,
          title: `Latest robot position ${robot.robot_id}`,
          icon: {
            path: w.google.maps.SymbolPath.BACKWARD_CLOSED_ARROW,
            scale: 6,
            fillColor: '#24483D',
            fillOpacity: 1,
            strokeColor: '#fff',
            strokeWeight: 1,
          },
        });
      }
    }

    return () => {
      const s = document.querySelector(`script[src*="maps.googleapis.com/maps/api/js?key=${MAP_KEY}"]`);
      if (s) s.remove();
    };
  }, [images, robot]);

  return (
    <div className="map-layout">
      <section className="panel map-panel">
        <div className="panel-head">
          <div>
            <h2>Live field map</h2>
            <p>Image capture pins and latest robot position are distinguished.</p>
          </div>
          <span className="tag tag-neutral">{valid.length} SESSION LOCATIONS</span>
        </div>
        {MAP_KEY && !mapFailed ? (
          <div id="google-map" className="map-canvas"/>
        ) : (
          <div className="map-unavailable">
            <MapPin size={26}/>
            <b>{mapFailed ? 'Google Maps unavailable' : 'Google Maps not configured'}</b>
            <p>
              {mapFailed
                ? 'Check the browser key, referrer restrictions, Maps JavaScript API and billing.'
                : 'Set VITE_GOOGLE_MAPS_API_KEY in frontend/.env.local. Actual coordinates will be mapped when available.'}
            </p>
          </div>
        )}
      </section>

      <section className="panel map-list">
        <div className="panel-head">
          <div>
            <h2>Live image locations</h2>
            <p>Only current-session received images.</p>
          </div>
        </div>
        {valid.length ? (
          valid.map((x: LiveImage) => (
            <button
              className={`map-row ${selected?.id === x.id ? 'selected' : ''}`}
              key={x.id}
              onClick={() => onSelect(x)}
            >
              <span className="pin">
                <MapPin size={17}/>
              </span>
              <span>
                <b>{x.robot_id} · {x.image_id}</b>
                <small>
                  {x.latitude?.toFixed(5)}, {x.longitude?.toFixed(5)} · {when(x.captured_at)}
                </small>
              </span>
            </button>
          ))
        ) : (
          <Empty
            icon={MapPin}
            title="No GPS locations received"
            text="No image in this session has a valid robot-provided GPS coordinate."
          />
        )}
      </section>
    </div>
  );
}
