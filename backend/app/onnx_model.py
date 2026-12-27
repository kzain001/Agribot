"""Lightweight YOLO inference with ONNX Runtime (no PyTorch needed)."""
from __future__ import annotations
import io, time, base64
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

CLASS_NAMES = ["Early Blight","Healthy","Late Blight","Leaf Miner","Leaf Mold",
               "Mosaic Virus","Septoria","Spider Mites","Yellow Leaf Curl Virus"]
CONF_THRESHOLD = 0.25
IOU_THRESHOLD = 0.45
IMG_SIZE = 640
_session = None

def load_session(model_path: Path):
    global _session
    if _session is None:
        import onnxruntime as ort
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        _session = ort.InferenceSession(str(model_path), sess_options=opts,
                                        providers=["CPUExecutionProvider"])
    return _session

def _letterbox(image: Image.Image):
    w, h = image.size
    scale = min(IMG_SIZE / w, IMG_SIZE / h)
    nw, nh = round(w * scale), round(h * scale)
    resized = image.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new("RGB", (IMG_SIZE, IMG_SIZE), (114, 114, 114))
    pad_x, pad_y = (IMG_SIZE - nw) // 2, (IMG_SIZE - nh) // 2
    canvas.paste(resized, (pad_x, pad_y))
    arr = np.asarray(canvas, dtype=np.float32) / 255.0
    return arr.transpose(2, 0, 1)[None], scale, pad_x, pad_y

def _nms(boxes, scores):
    keep = []
    order = scores.argsort()[::-1]
    while len(order):
        i = order[0]; keep.append(i)
        if len(order) == 1: break
        rest = order[1:]
        xx1 = np.maximum(boxes[i,0], boxes[rest,0]); yy1 = np.maximum(boxes[i,1], boxes[rest,1])
        xx2 = np.minimum(boxes[i,2], boxes[rest,2]); yy2 = np.minimum(boxes[i,3], boxes[rest,3])
        inter = np.maximum(0, xx2-xx1) * np.maximum(0, yy2-yy1)
        area_i = (boxes[i,2]-boxes[i,0]) * (boxes[i,3]-boxes[i,1])
        area_r = (boxes[rest,2]-boxes[rest,0]) * (boxes[rest,3]-boxes[rest,1])
        iou = inter / (area_i + area_r - inter + 1e-9)
        order = rest[iou < IOU_THRESHOLD]
    return keep

def run_onnx_inference(data: bytes, model_path: Path) -> dict:
    image = Image.open(io.BytesIO(data)).convert("RGB"); image.load()
    session = load_session(model_path)
    inp, scale, pad_x, pad_y = _letterbox(image)
    started = time.perf_counter()
    out = session.run(None, {session.get_inputs()[0].name: inp})[0][0]  # (13, 8400)
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    pred = out.T  # (8400, 13): cx, cy, w, h, class scores...
    class_scores = pred[:, 4:]
    class_ids = class_scores.argmax(axis=1)
    confidences = class_scores.max(axis=1)
    mask = confidences >= CONF_THRESHOLD
    detections = []
    if mask.any():
        p, cids, confs = pred[mask], class_ids[mask], confidences[mask]
        boxes = np.empty((len(p), 4), dtype=np.float32)
        boxes[:,0] = (p[:,0] - p[:,2]/2 - pad_x) / scale
        boxes[:,1] = (p[:,1] - p[:,3]/2 - pad_y) / scale
        boxes[:,2] = (p[:,0] + p[:,2]/2 - pad_x) / scale
        boxes[:,3] = (p[:,1] + p[:,3]/2 - pad_y) / scale
        boxes[:,[0,2]] = boxes[:,[0,2]].clip(0, image.width)
        boxes[:,[1,3]] = boxes[:,[1,3]].clip(0, image.height)
        for i in _nms(boxes, confs):
            cid, conf = int(cids[i]), float(confs[i])
            detections.append({"class_id": cid,
                "class_name": CLASS_NAMES[cid] if cid < len(CLASS_NAMES) else str(cid),
                "confidence": round(conf, 6), "confidence_percent": round(conf*100, 2),
                "box": [round(float(v), 2) for v in boxes[i]]})
    annotated = image.copy(); draw = ImageDraw.Draw(annotated)
    for d in detections:
        x1,y1,x2,y2 = d["box"]
        draw.rectangle([x1,y1,x2,y2], outline=(255,0,0), width=max(2, image.width//300))
        draw.text((x1, max(0,y1-14)), f"{d['class_name']} {d['confidence_percent']:.0f}%", fill=(255,0,0))
    buf = io.BytesIO(); annotated.save(buf, format="JPEG", quality=90)
    return {"model": model_path.name, "inference_ms": elapsed_ms,
            "image_width": image.width, "image_height": image.height,
            "detection_count": len(detections), "detections": detections,
            "annotated_image": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()}
