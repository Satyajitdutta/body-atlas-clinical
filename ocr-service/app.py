import base64
import os
import tempfile
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from liteparse import LiteParse

app = FastAPI(title="BodyAtlas OCRia-nano-1 Service")
parser = LiteParse(ocr_backend="ocria-nano", output_format="markdown")


class OcrImageRequest(BaseModel):
    imageBase64: str
    filename: str = "scan.jpg"


@app.get("/health")
def health():
    return {"status": "ok", "engine": "ocria-nano-1 (LiteParse)"}


@app.post("/ocr")
def run_ocr(req: OcrImageRequest):
    try:
        raw_b64 = req.imageBase64.split(",", 1)[-1]
        img_bytes = base64.b64decode(raw_b64)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image: {exc}")

    suffix = os.path.splitext(req.filename)[1] or ".jpg"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(img_bytes)
        tmp_path = tmp.name

    try:
        result = parser.parse(tmp_path)
        text = getattr(result, "text", None) or str(result)
        return {"engine": "ocria-nano-1", "text": text}
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
