"""
Receipt OCR extraction service powered by Pillow and Tesseract OCR.

Safety guards:
- Limits decoded image pixels (`MAX_IMAGE_PIXELS`) and dimensions (`MAX_DIMENSION`).
- Enforces an explicit subprocess execution timeout (`OCR_TIMEOUT_SECONDS`).
- Cleans up temporary preprocessed files unconditionally in `finally`.
- Uses `Decimal` for all parsed monetary totals and line-item amounts.
"""

import os
import re
import tempfile
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from io import BytesIO
from typing import Dict, List, Optional

import pytesseract
from PIL import Image, ImageEnhance, ImageOps, UnidentifiedImageError
from pytesseract import Output

from app.core.config import get_settings

MAX_IMAGE_PIXELS = 16_777_216  # 4096 x 4096
MAX_DIMENSION = 4096
OCR_TIMEOUT_SECONDS = 15

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

DEFAULT_WINDOWS_TESSERACT = r"C:\Program Files\Tesseract-OCR\tesseract.exe"

MONTH_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%d/%m/%y",
    "%d-%m-%y",
    "%d %b %Y",
    "%d %B %Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%b %d %Y",
    "%B %d %Y",
)

DATE_PATTERNS = [
    re.compile(r"\b(\d{4}[-/]\d{1,2}[-/]\d{1,2})\b"),
    re.compile(r"\b(\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b"),
    re.compile(r"\b(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b"),
    re.compile(r"\b([A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})\b"),
]

AMOUNT_TOKEN_RE = re.compile(
    r"(?:₹|INR|Rs\.?|\$|EUR|GBP)?\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})|\d+(?:\.\d{1,2}))",
    re.IGNORECASE,
)

TOTAL_KEYWORDS = (
    "grand total",
    "net total",
    "total payable",
    "amount payable",
    "amount due",
    "balance due",
    "bill total",
    "invoice total",
    "total",
)

SUMMARY_SKIP_KEYWORDS = (
    "subtotal",
    "sub total",
    "sub-total",
    "tax",
    "gst",
    "cgst",
    "sgst",
    "vat",
    "discount",
    "tip",
    "service charge",
    "change",
    "cash",
    "card",
    "balance",
    "total",
    "amount",
)

HEADER_SKIP_RE = re.compile(
    r"^(receipt|tax\s*invoice|invoice|bill|date|time|tel|phone|gstin|order|#|\d+[\W\d]*)$",
    re.IGNORECASE,
)


class ImageValidationError(ValueError):
    """Raised when uploaded bytes are not a valid or safe image."""


class OcrExecutionError(RuntimeError):
    """Raised when Tesseract fails or times out."""


@dataclass
class ParsedReceiptData:
    raw_text: str
    confidence: Decimal
    merchant: Optional[str]
    receipt_date: Optional[date]
    total_amount: Optional[Decimal]
    line_items: List[Dict[str, str]]


def _configure_tesseract() -> str:
    settings = get_settings()
    cmd = (settings.tesseract_cmd or "").strip()
    if not cmd and os.path.isfile(DEFAULT_WINDOWS_TESSERACT):
        cmd = DEFAULT_WINDOWS_TESSERACT
    if cmd:
        pytesseract.pytesseract.tesseract_cmd = cmd
    return cmd


def validate_and_inspect_image(raw_bytes: bytes) -> tuple[str, int, int]:
    """
    Verify actual image content, format, and dimensions without trusting filename alone.

    Returns `(pil_format, width, height)`.
    """
    try:
        with Image.open(BytesIO(raw_bytes)) as probe:
            probe.verify()
        with Image.open(BytesIO(raw_bytes)) as img:
            transposed = ImageOps.exif_transpose(img)
            width, height = transposed.size
            fmt = (img.format or "").upper()
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise ImageValidationError("Uploaded file is not a valid or supported image") from exc

    if width <= 0 or height <= 0:
        raise ImageValidationError("Uploaded image has invalid dimensions")
    if width > MAX_DIMENSION or height > MAX_DIMENSION or (width * height) > MAX_IMAGE_PIXELS:
        raise ImageValidationError(
            f"Image dimensions exceed maximum allowed size ({MAX_DIMENSION}x{MAX_DIMENSION})"
        )
    if fmt not in {"PNG", "JPEG", "WEBP", "BMP", "TIFF"}:
        raise ImageValidationError("Unsupported image format")
    return fmt, width, height


def _preprocess_for_ocr(raw_bytes: bytes) -> Image.Image:
    """Normalize orientation, grayscale, contrast, and scale for sharper OCR."""
    with Image.open(BytesIO(raw_bytes)) as img:
        normalized = ImageOps.exif_transpose(img).convert("L")
        width, height = normalized.size
        if width < 1200:
            scale = min(2.0, 1200.0 / max(1, width))
            new_size = (max(1, int(width * scale)), max(1, int(height * scale)))
            normalized = normalized.resize(new_size, Image.Resampling.LANCZOS)
        enhanced = ImageEnhance.Contrast(normalized).enhance(1.6)
        return enhanced.copy()


def _parse_decimal_candidate(token: str) -> Optional[Decimal]:
    cleaned = token.replace(",", "").strip()
    try:
        val = Decimal(cleaned)
    except (InvalidOperation, ValueError):
        return None
    if not val.is_finite() or val <= Decimal("0") or val > Decimal("99999999.99"):
        return None
    return val.quantize(Decimal("0.01"))


def _parse_merchant(lines: List[str]) -> Optional[str]:
    for line in lines[:6]:
        candidate = re.sub(r"\s+", " ", line).strip(" -:|*")
        if len(candidate) < 2:
            continue
        if HEADER_SKIP_RE.match(candidate):
            continue
        if not re.search(r"[A-Za-z]{2,}", candidate):
            continue
        return candidate[:150]
    return None


def _parse_receipt_date(raw_text: str) -> Optional[date]:
    for pattern in DATE_PATTERNS:
        for match in pattern.finditer(raw_text):
            raw_token = re.sub(r"\s+", " ", match.group(1)).strip()
            for fmt in MONTH_FORMATS:
                try:
                    parsed = datetime.strptime(raw_token, fmt).date()
                    if 1990 <= parsed.year <= 2100:
                        return parsed
                except ValueError:
                    continue
    return None


def _parse_total_and_items(lines: List[str]) -> tuple[Optional[Decimal], List[Dict[str, str]]]:
    prioritized_totals: List[tuple[int, Decimal]] = []
    all_amounts: List[Decimal] = []
    line_items: List[Dict[str, str]] = []

    for line in lines:
        lower = line.lower()
        matches = list(AMOUNT_TOKEN_RE.finditer(line))
        if not matches:
            continue

        line_amounts = [
            amt for m in matches if (amt := _parse_decimal_candidate(m.group(1))) is not None
        ]
        if not line_amounts:
            continue
        all_amounts.extend(line_amounts)

        matched_priority = None
        for idx, kw in enumerate(TOTAL_KEYWORDS):
            if kw in lower and "subtotal" not in lower and "sub total" not in lower:
                matched_priority = idx
                break

        if matched_priority is not None:
            prioritized_totals.append((matched_priority, line_amounts[-1]))
            continue

        if any(skip in lower for skip in SUMMARY_SKIP_KEYWORDS):
            continue

        last_match = matches[-1]
        item_amt = _parse_decimal_candidate(last_match.group(1))
        desc_part = line[: last_match.start()].strip(" -:\t|.")
        if item_amt is not None and len(desc_part) >= 2 and re.search(r"[A-Za-z]", desc_part):
            line_items.append(
                {
                    "description": re.sub(r"\s+", " ", desc_part)[:120],
                    "amount": str(item_amt),
                }
            )

    total_amount: Optional[Decimal] = None
    if prioritized_totals:
        prioritized_totals.sort(key=lambda pair: (pair[0], -pair[1]))
        total_amount = prioritized_totals[0][1]
    elif all_amounts:
        total_amount = max(all_amounts)

    return total_amount, line_items


def parse_receipt_text(raw_text: str, confidence: Decimal) -> ParsedReceiptData:
    """Parse merchant, date, Decimal total amount, and line items from OCR text."""
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    merchant = _parse_merchant(lines)
    receipt_date = _parse_receipt_date(raw_text)
    total_amount, line_items = _parse_total_and_items(lines)
    return ParsedReceiptData(
        raw_text=raw_text.strip(),
        confidence=confidence,
        merchant=merchant,
        receipt_date=receipt_date,
        total_amount=total_amount,
        line_items=line_items,
    )


def extract_receipt_data(raw_bytes: bytes) -> ParsedReceiptData:
    """Run Tesseract OCR on validated receipt image bytes with timeout and cleanup."""
    _configure_tesseract()
    preprocessed = _preprocess_for_ocr(raw_bytes)
    temp_path: Optional[str] = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=".png") as tmp:
            temp_path = tmp.name
        preprocessed.save(temp_path, format="PNG")

        data = pytesseract.image_to_data(
            temp_path,
            lang="eng",
            config="--psm 6",
            output_type=Output.DICT,
            timeout=OCR_TIMEOUT_SECONDS,
        )
        raw_text = pytesseract.image_to_string(
            temp_path,
            lang="eng",
            config="--psm 6",
            timeout=OCR_TIMEOUT_SECONDS,
        )

        conf_values: List[Decimal] = []
        for conf_raw, txt in zip(data.get("conf", []), data.get("text", [])):
            if not str(txt).strip():
                continue
            try:
                conf_num = Decimal(str(conf_raw))
            except (InvalidOperation, ValueError):
                continue
            if conf_num >= Decimal("0"):
                conf_values.append(conf_num)

        if conf_values:
            avg_conf = (sum(conf_values) / Decimal(len(conf_values))).quantize(Decimal("0.01"))
        else:
            avg_conf = Decimal("0.00")

        return parse_receipt_text(raw_text, avg_conf)
    except (pytesseract.TesseractError, RuntimeError, OSError) as exc:
        raise OcrExecutionError(f"Tesseract OCR processing failed: {exc}") from exc
    finally:
        preprocessed.close()
        if temp_path and os.path.exists(temp_path):
            try:
                os.unlink(temp_path)
            except OSError:
                pass
