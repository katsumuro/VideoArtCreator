#!/usr/bin/env python3
"""
Video Art Creator - Python backend server
Provides image segmentation via rembg or fallback methods.
"""

import argparse
import base64
import io
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

try:
    from rembg import remove
    from PIL import Image
    HAS_REMBG = True
    print("[backend] rembg available", flush=True)
except ImportError:
    HAS_REMBG = False
    print("[backend] rembg not available, using fallback", flush=True)

try:
    from PIL import Image, ImageFilter, ImageOps
    HAS_PIL = True
except ImportError:
    HAS_PIL = False
    print("[backend] PIL not available", flush=True)


def segment_with_rembg(image_bytes: bytes) -> bytes:
    """Remove background using rembg and return alpha-mask PNG."""
    img = Image.open(io.BytesIO(image_bytes)).convert("RGBA")
    result = remove(img)
    # Extract alpha channel as mask
    r, g, b, a = result.split()
    mask = Image.new("RGBA", img.size, (255, 255, 255, 0))
    mask.putalpha(a)
    out = io.BytesIO()
    mask.save(out, format="PNG")
    return out.getvalue()


def segment_fallback(image_bytes: bytes) -> bytes:
    """Simple GrabCut-like fallback: return center-crop mask."""
    if not HAS_PIL:
        raise RuntimeError("PIL not available")

    img = Image.open(io.BytesIO(image_bytes)).convert("L")
    w, h = img.size

    # Simple threshold-based mask: bright center region
    import numpy as np
    arr = np.array(img, dtype=float)

    # Create a radial weight that emphasizes the center
    cy, cx = h / 2, w / 2
    Y, X = np.mgrid[0:h, 0:w]
    dist = np.sqrt(((X - cx) / (w * 0.4)) ** 2 + ((Y - cy) / (h * 0.4)) ** 2)
    weight = np.clip(1.0 - dist, 0, 1)

    # Normalize brightness
    norm = (arr - arr.min()) / max(arr.max() - arr.min(), 1)
    score = norm * 0.5 + weight * 0.5

    mask_arr = (score > 0.4).astype(np.uint8) * 255

    # Create RGBA mask image
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, 0] = 255
    rgba[:, :, 1] = 255
    rgba[:, :, 2] = 255
    rgba[:, :, 3] = mask_arr

    out_img = Image.fromarray(rgba, "RGBA")
    out = io.BytesIO()
    out_img.save(out, format="PNG")
    return out.getvalue()


class RequestHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        # Suppress default logging
        pass

    def do_POST(self):
        if self.path == "/segment":
            content_length = int(self.headers.get("Content-Length", 0))
            body = self.rfile.read(content_length)

            try:
                data = json.loads(body)
                # Expect base64 image (data URL or raw)
                image_b64 = data.get("image", "")
                if "," in image_b64:
                    image_b64 = image_b64.split(",", 1)[1]
                image_bytes = base64.b64decode(image_b64)

                if HAS_REMBG:
                    mask_bytes = segment_with_rembg(image_bytes)
                elif HAS_PIL:
                    mask_bytes = segment_fallback(image_bytes)
                else:
                    raise RuntimeError("No segmentation backend available")

                mask_b64 = "data:image/png;base64," + base64.b64encode(mask_bytes).decode()
                response = json.dumps({"mask": mask_b64}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(response)))
                self.end_headers()
                self.wfile.write(response)

            except Exception as e:
                error_response = json.dumps({"error": str(e)}).encode()
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(error_response)))
                self.end_headers()
                self.wfile.write(error_response)

        elif self.path == "/health":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"ok")
        else:
            self.send_response(404)
            self.end_headers()

    def do_GET(self):
        if self.path == "/health":
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"status":"ok","rembg":' + (b'true' if HAS_REMBG else b'false') + b'}')
        else:
            self.send_response(404)
            self.end_headers()


def main():
    parser = argparse.ArgumentParser(description="Video Art Creator Python backend")
    parser.add_argument("--port", type=int, default=5050)
    args = parser.parse_args()

    server = HTTPServer(("127.0.0.1", args.port), RequestHandler)
    print(f"[backend] Listening on 127.0.0.1:{args.port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
