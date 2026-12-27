# AgriBot — local FastAPI field monitor

This keeps the existing React/Vite dashboard and CSS while replacing Firebase communication with a local FastAPI service. Robot-uploaded images enter an in-memory queue and are automatically processed with the supplied trained YOLOv8 weights at `backend/models/best.pt`. The model is loaded once and is not retrained or replaced. The dashboard polls the local API every two seconds and updates image status, model results, GPS coordinates, robot status, and the existing map/list components without a refresh.

## Requirements
- Windows 10/11, macOS, or Linux
- Python 3.11 recommended
- Node.js LTS and npm
- Laptop and robot connected to the same Wi-Fi/LAN

## Start FastAPI (Windows PowerShell)
```powershell
cd path\to\smart-irrigation-system\backend
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```
The `0.0.0.0` bind allows LAN clients to connect. Find the laptop IPv4 address with `ipconfig`; for the supplied network example it is `192.168.100.126`. Use the laptop's current address, which may change. Allow inbound TCP port 8000 in Windows Firewall on a private network if prompted. Do not expose this unauthenticated development API to the public internet.

Check `http://127.0.0.1:8000/api/health` on the laptop. Swagger docs are at `http://127.0.0.1:8000/docs`.

## Start the existing frontend
Open a second terminal:
```powershell
cd path\to\smart-irrigation-system\frontend
npm install
Copy-Item .env.example .env.local
npm run dev -- --host 0.0.0.0
```
Open `http://localhost:5173` on the laptop. Vite proxies `/api` to FastAPI on port 8000. The optional Google Maps key remains `VITE_GOOGLE_MAPS_API_KEY` in `frontend/.env.local`; it is only needed for the map canvas.

## Robot API contract
Base URL for the supplied laptop address: `http://192.168.100.126:8000` (replace with the current laptop LAN IPv4 address).

### Upload an image — automatic inference
`POST /api/robot/images` as `multipart/form-data`:
- `file`: plant image (JPG/JPEG, PNG, WEBP, BMP; max 10 MB)
- `robot_id`: required robot identifier, e.g. `robot-01`
- `image_id`: optional unique capture ID; use the same ID when retrying the same upload
- `latitude` and `longitude`: optional but must be supplied together and within valid ranges
- `captured_at`: optional ISO-8601 timestamp

Example with curl:
```bash
curl -X POST "http://192.168.100.126:8000/api/robot/images" \
  -F "robot_id=robot-01" \
  -F "image_id=capture-0001" \
  -F "captured_at=2026-10-24T01:00:00+05:00" \
  -F "latitude=24.8607" -F "longitude=67.0011" \
  -F "file=@plant.jpg;type=image/jpeg"
```
The API returns HTTP 202 with `image_id`, `status` and `result_url`. A repeated `image_id` with identical image content and robot is idempotent; reusing it for different content or a different robot returns HTTP 409.

### Poll for result/status
`GET /api/robot/images/{image_id}` returns `pending`, `processing`, `completed`, or `failed`. On completion, it includes `detections` (class, confidence, bounding box), `annotated_image`, inference time, image dimensions, and the same GPS coordinates. Poll until `completed` or `failed`.

### Robot heartbeat
`POST /api/robot/heartbeat` with JSON:
```json
{"robot_id":"robot-01","latitude":24.8607,"longitude":67.0011,"firmware_version":"1.0"}
```
Coordinates may both be `null`/omitted. `GET /api/robots` returns the latest robot status. `GET /api/images` returns the most recent 50 image jobs. `GET /api/health` reports API and weights availability. `POST /api/predict` remains available for the existing dashboard's manual test/upload control; robot uploads do not depend on it.

## How automatic processing works
1. FastAPI validates image format/size and optional GPS values.
2. It assigns/accepts an image ID, retains the image in memory, and enqueues the job.
3. A background worker runs the existing `best.pt` model in a thread so HTTP handling remains responsive.
4. Job status/results and the image's GPS metadata are exposed from the same job record.
5. The dashboard polls `/api/images` and `/api/robots` every two seconds; the existing page widgets and map markers update from returned data.
6. The robot polls its result endpoint using the exact image ID it uploaded.

## Testing
1. Start the backend and frontend as above; verify `/api/health` says `api: true` and `ai_model: weights_available`.
2. From another device on the same Wi-Fi, open `http://192.168.100.126:8000/docs` to check LAN access (substitute the current address).
3. Upload a real image using the curl example. Verify HTTP 202 and note `image_id`.
4. Poll `/api/robot/images/capture-0001` until status is `completed` or `failed`; verify the actual class/confidence/boxes and coordinate association.
5. Verify the image and result appear in the dashboard within a few seconds, and that a valid GPS location appears in the field map when Google Maps is configured.
6. Try an invalid file type (expected 415), a corrupt image (400), an oversized image (413), and a conflicting duplicate ID (409).
7. Run backend tests from `backend`: `python -m pytest -q`.

## Important limitations
- Jobs, images, results, and robot heartbeats are stored in process memory only. They are lost when the backend restarts, and this is not a durable queue/database. Use unique IDs and retry uploads after network failures; for production reliability, add persistence only after approval.
- The API currently has no authentication. Use only on a trusted private LAN and do not port-forward it to the internet.
- Real inference requires installing `backend/requirements.txt` successfully on the target machine. If `best.pt` or Ultralytics is unavailable, jobs are marked failed; no fake predictions are generated.
- A successful end-to-end test requires the physical robot firmware to send the multipart fields above and poll the result endpoint. This source package cannot prove the robot hardware/firmware is configured or that the laptop firewall permits LAN access.
