from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image, UnidentifiedImageError
from pydantic import BaseModel, Field

from app.config import settings

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s"
)
log = logging.getLogger("agribot")

MODEL_DIR = Path(__file__).resolve().parents[1] / "models"
ONNX_PATH = MODEL_DIR / "best.onnx"
MODEL_PATH = MODEL_DIR / "best.pt"
MODEL_URL = __import__("os").environ.get("MODEL_URL", "")

def ensure_onnx_model() -> bool:
    """Download the ONNX model once if MODEL_URL is set (cloud deployment)."""
    if ONNX_PATH.is_file():
        return True
    if not MODEL_URL:
        return False
    import urllib.request
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    tmp = ONNX_PATH.with_suffix(".tmp")
    urllib.request.urlretrieve(MODEL_URL, tmp)
    tmp.replace(ONNX_PATH)
    log.info("Downloaded ONNX model from MODEL_URL")
    return True
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_RETAINED_JOBS = 50
ALLOWED_TYPES = {"image/jpeg", "image/png", "image/webp", "image/bmp"}

JOBS: dict[str, dict[str, Any]] = {}
ROBOTS: dict[str, dict[str, Any]] = {}
QUEUE: asyncio.Queue[str] = asyncio.Queue()
WORKER: asyncio.Task | None = None


def utcnow() -> str:
    """Return current UTC timestamp in ISO 8601 format."""
    return datetime.now(timezone.utc).isoformat()


def parse_iso_timestamp(ts: Any) -> datetime | None:
    """Safely parse naive or aware ISO timestamp strings to timezone-aware UTC datetime."""
    if not ts:
        return None
    try:
        s = str(ts).strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except (ValueError, TypeError):
        return None


def parse_float_coord(val: Any) -> float | None:
    """Safely parse coordinates from numeric values or form strings."""
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    s = str(val).strip()
    if not s or s.lower() in ("null", "none", "undefined"):
        return None
    try:
        return float(s)
    except (ValueError, TypeError):
        return None


def valid_coordinates(latitude: float | None, longitude: float | None) -> bool:
    """Validate latitude and longitude ranges."""
    return (latitude is None and longitude is None) or (
        latitude is not None
        and longitude is not None
        and -90 <= latitude <= 90
        and -180 <= longitude <= 180
    )


@lru_cache(maxsize=1)
def load_model():
    """Load the trained YOLOv8 model weights."""
    if not MODEL_PATH.is_file():
        raise FileNotFoundError(f"Trained model weights were not found at {MODEL_PATH}")
    from ultralytics import YOLO

    log.info("Loading trained model weights: %s", MODEL_PATH.name)
    return YOLO(str(MODEL_PATH))


def run_inference(data: bytes) -> dict[str, Any]:
    """Execute YOLOv8 inference on image bytes and return annotations."""
    if ensure_onnx_model():
        from app.onnx_model import run_onnx_inference
        return run_onnx_inference(data, ONNX_PATH)
    image = Image.open(io.BytesIO(data)).convert("RGB")
    image.load()
    model = load_model()

    started = time.perf_counter()
    result = model.predict(source=image, verbose=False)[0]
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)

    detections = []
    boxes = result.boxes
    if boxes is not None:
        for box in boxes:
            class_id = int(box.cls[0].item())
            confidence = float(box.conf[0].item())
            coords = [round(float(value), 2) for value in box.xyxy[0].tolist()]
            names = result.names
            if isinstance(names, dict):
                class_name = names.get(class_id, str(class_id))
            else:
                class_name = names[class_id]

            detections.append({
                "class_id": class_id,
                "class_name": str(class_name),
                "confidence": round(confidence, 6),
                "confidence_percent": round(confidence * 100, 2),
                "box": coords,
            })

    annotated = result.plot()
    rendered = Image.fromarray(annotated[:, :, ::-1])
    output = io.BytesIO()
    rendered.save(output, format="JPEG", quality=90)

    return {
        "model": MODEL_PATH.name,
        "inference_ms": elapsed_ms,
        "image_width": image.width,
        "image_height": image.height,
        "detection_count": len(detections),
        "detections": detections,
        "annotated_image": "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode("ascii"),
    }


async def worker_loop() -> None:
    """Background queue worker for processing incoming robot images."""
    while True:
        image_id = await QUEUE.get()
        job = JOBS.get(image_id)
        if not job:
            QUEUE.task_done()
            continue

        job["status"] = "processing"
        job["updated_at"] = utcnow()

        try:
            image_bytes = job.get("_image_bytes")
            if not image_bytes:
                raise ValueError("Image data bytes missing for inference.")
            output = await asyncio.to_thread(run_inference, image_bytes)
            job.update(output)
            job["status"] = "completed"
            job["processed_at"] = utcnow()
            job.pop("_image_bytes", None)
            log.info(
                "Image processed image_id=%s robot_id=%s detections=%s",
                image_id,
                job.get("robot_id"),
                job.get("detection_count"),
            )
        except Exception as exc:
            job["status"] = "failed"
            job["error"] = (
                str(exc)
                if not isinstance(exc, (FileNotFoundError, ModuleNotFoundError))
                else "Trained model weights or YOLO dependencies are missing. Check backend setup."
            )
            log.exception("Image processing failed image_id=%s", image_id)
        finally:
            QUEUE.task_done()


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan manager to start and stop background worker cleanly."""
    global WORKER
    WORKER = asyncio.create_task(worker_loop())
    yield
    if WORKER:
        WORKER.cancel()
        try:
            await WORKER
        except asyncio.CancelledError:
            pass


app = FastAPI(title="AgriBot FastAPI bridge", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in settings.allowed_origins.split(",") if x.strip()] or ["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


class Heartbeat(BaseModel):
    robot_id: str = Field(min_length=1, max_length=100)
    latitude: float | None = None
    longitude: float | None = None
    firmware_version: str | None = None
    captured_at: str | None = None


@app.get("/api/health")
def health():
    """Health check endpoint reporting API status and model availability."""
    return {
        "api": True,
        "ai_model": "weights_available" if (ONNX_PATH.is_file() or MODEL_PATH.is_file() or MODEL_URL) else "weights_missing",
        "model_loaded": load_model.cache_info().currsize > 0,
        "pending_jobs": QUEUE.qsize(),
        "permanent_local_storage": False,
        "server_time": utcnow(),
    }


@app.post("/api/robot/heartbeat")
def heartbeat(body: Heartbeat):
    """Receive heartbeat from field robot and update status."""
    if not valid_coordinates(body.latitude, body.longitude):
        raise HTTPException(
            status_code=422,
            detail="Provide both latitude and longitude, within valid ranges.",
        )

    robot = ROBOTS.setdefault(body.robot_id, {"robot_id": body.robot_id})
    robot["last_heartbeat"] = body.captured_at or utcnow()
    if body.firmware_version:
        robot["firmware_version"] = body.firmware_version
    if body.latitude is not None and body.longitude is not None:
        robot["latitude"] = body.latitude
        robot["longitude"] = body.longitude

    return {"success": True, "robot": robot}


async def receive_image(
    file: UploadFile,
    robot_id: str,
    image_id: str | None,
    latitude: float | None,
    longitude: float | None,
    captured_at: str | None,
):
    """Internal helper to validate, store, and enqueue uploaded robot images."""
    if not robot_id.strip():
        raise HTTPException(status_code=422, detail="robot_id is required.")
    if not valid_coordinates(latitude, longitude):
        raise HTTPException(
            status_code=422,
            detail="GPS coordinates must be supplied together and be in valid ranges.",
        )

    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image type. Upload JPG, PNG, WEBP, or BMP.",
        )

    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image is too large. Maximum upload size is 10 MB.",
        )

    try:
        image = Image.open(io.BytesIO(data))
        image.verify()
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file could not be decoded as an image.",
        )

    digest = hashlib.sha256(data).hexdigest()
    job_id = (image_id or "").strip() or str(uuid4())
    existing = JOBS.get(job_id)

    if existing:
        if existing.get("sha256") != digest or existing.get("robot_id") != robot_id:
            raise HTTPException(
                status_code=409,
                detail="image_id already exists for a different image or robot.",
            )
        return {
            "success": True,
            "duplicate": True,
            "image_id": job_id,
            "status": existing["status"],
            "result_url": f"/api/robot/images/{job_id}",
        }

    original_image = Image.open(io.BytesIO(data)).convert("RGB")
    original_image.load()
    buffer = io.BytesIO()
    original_image.save(buffer, format="JPEG", quality=88)
    image_data_url = "data:image/jpeg;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")

    # Ensure a valid timestamp fallback if client passed missing or invalid string
    clean_timestamp = captured_at
    if not clean_timestamp or not parse_iso_timestamp(clean_timestamp):
        clean_timestamp = utcnow()

    job = {
        "id": job_id,
        "image_id": job_id,
        "robot_id": robot_id,
        "captured_at": clean_timestamp,
        "received_at": utcnow(),
        "latitude": latitude,
        "longitude": longitude,
        "status": "pending",
        "source": "robot",
        "filename": Path(file.filename or f"{job_id}.jpg").name,
        "image_url": image_data_url,
        "original_data_url": image_data_url,
        "sha256": digest,
        "_image_bytes": data,
    }

    JOBS[job_id] = job

    # Prune oldest jobs to avoid memory exhaustion
    if len(JOBS) > MAX_RETAINED_JOBS:
        oldest_keys = sorted(
            JOBS.keys(),
            key=lambda k: JOBS[k].get("received_at", "")
        )[:-MAX_RETAINED_JOBS]
        for k in oldest_keys:
            JOBS.pop(k, None)

    robot = ROBOTS.setdefault(robot_id, {"robot_id": robot_id})
    robot["last_heartbeat"] = utcnow()
    if latitude is not None and longitude is not None:
        robot["latitude"] = latitude
        robot["longitude"] = longitude

    await QUEUE.put(job_id)
    log.info("Image queued image_id=%s robot_id=%s", job_id, robot_id)

    return {
        "success": True,
        "duplicate": False,
        "image_id": job_id,
        "status": "pending",
        "result_url": f"/api/robot/images/{job_id}",
    }


@app.post("/api/robot/images", status_code=202)
async def robot_upload_image(
    file: UploadFile = File(...),
    robot_id: str = Form(...),
    image_id: str | None = Form(default=None),
    latitude: Any = Form(default=None),
    longitude: Any = Form(default=None),
    captured_at: str | None = Form(default=None),
):
    """Receive an image from the mobile app or robot for automated inference."""
    parsed_lat = parse_float_coord(latitude)
    parsed_lng = parse_float_coord(longitude)
    return await receive_image(
        file=file,
        robot_id=robot_id,
        image_id=image_id,
        latitude=parsed_lat,
        longitude=parsed_lng,
        captured_at=captured_at,
    )


@app.post("/api/predict")
async def predict(file: UploadFile = File(...)):
    """Manual test endpoint for single image prediction."""
    content_type = (file.content_type or "").lower().split(";")[0].strip()
    if content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image type. Upload a JPG, PNG, WEBP, or BMP image.",
        )

    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Image is too large. Maximum upload size is 10 MB.",
        )

    try:
        Image.open(io.BytesIO(data)).verify()
    except (UnidentifiedImageError, OSError, ValueError):
        raise HTTPException(
            status_code=400,
            detail="The uploaded file could not be decoded as an image.",
        )

    try:
        output = await asyncio.to_thread(run_inference, data)
        return {
            "success": True,
            "filename": Path(file.filename or "plant-image").name,
            **output,
        }
    except (FileNotFoundError, ModuleNotFoundError) as exc:
        raise HTTPException(status_code=503, detail=f"Model unavailable: {exc}")
    except Exception as exc:
        log.exception("Manual prediction failed")
        raise HTTPException(status_code=500, detail=f"Model inference failed: {exc}")


@app.get("/api/robot/images/{image_id}")
def robot_get_result(image_id: str):
    """Poll endpoint for robot to retrieve inference results for an uploaded image."""
    job = JOBS.get(image_id)
    if not job:
        raise HTTPException(status_code=404, detail="Unknown image_id.")
    return {
        k: v for k, v in job.items()
        if not k.startswith("_") and k != "sha256"
    }


@app.get("/api/images")
def list_images():
    """Return the recent image jobs for the live dashboard."""
    return [
        {
            "id": x["id"],
            **{k: v for k, v in x.items() if not k.startswith("_") and k not in {"id", "sha256"}},
        }
        for x in sorted(
            JOBS.values(),
            key=lambda item: item.get("received_at", ""),
            reverse=True,
        )[:50]
    ]


@app.get("/api/robots")
def list_robots():
    """List robots with calculated online status."""
    now = datetime.now(timezone.utc)
    result = []
    for robot in ROBOTS.values():
        row = dict(robot)
        stamp = parse_iso_timestamp(row.get("last_heartbeat"))
        if stamp:
            row["online"] = abs((now - stamp).total_seconds()) < 120
        else:
            row["online"] = False
        result.append(row)
    return result


@app.post("/api/session/clear")
def clear_session():
    """Clear session images from in-memory store."""
    JOBS.clear()
    log.info("Session image jobs cleared by user request.")
    return {"success": True, "message": "Session jobs cleared."}


@app.get("/")
def root():
    """Root endpoint describing the AgriBot service."""
    return {
        "name": "AgriBot",
        "status": "ready",
        "note": "FastAPI receives robot images and automatically processes them with the existing trained YOLOv8 model.",
    }
