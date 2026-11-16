"""Resume file handling: validation, safe storage and text extraction."""
import os
import re
import uuid

from flask import current_app
from werkzeug.utils import secure_filename

# File signatures ("magic bytes") used to verify the real file type
PDF_SIGNATURE = b"%PDF"
ZIP_SIGNATURE = b"PK\x03\x04"  # DOCX files are ZIP archives

MIN_TEXT_LENGTH = 100
MAX_TEXT_LENGTH = 60000


class ResumeError(Exception):
    """Raised for invalid uploads or unreadable files (message is user-safe)."""


def get_extension(filename):
    return filename.rsplit(".", 1)[1].lower() if "." in filename else ""


def validate_upload(file_storage):
    """Check presence, extension, signature and size. Returns (safe_name, ext, size)."""
    if file_storage is None or not file_storage.filename:
        raise ResumeError("Please choose a resume file to upload.")
    safe_name = secure_filename(file_storage.filename) or "resume"
    ext = get_extension(file_storage.filename)
    if len(safe_name) > 200:  # column is VARCHAR(255); keep the extension visible
        safe_name = safe_name[:190] + (f".{ext}" if ext else "")
    if ext not in current_app.config["ALLOWED_RESUME_EXTENSIONS"]:
        raise ResumeError("Only PDF and DOCX files are allowed.")

    stream = file_storage.stream
    stream.seek(0, os.SEEK_END)
    size = stream.tell()
    stream.seek(0)
    if size == 0:
        raise ResumeError("The uploaded file is empty.")
    if size > current_app.config["MAX_CONTENT_LENGTH"]:
        raise ResumeError("The file is too large. Maximum size is 5 MB.")

    header = stream.read(4)
    stream.seek(0)
    if ext == "pdf" and not header.startswith(PDF_SIGNATURE):
        raise ResumeError("This file is not a valid PDF document.")
    if ext == "docx" and header != ZIP_SIGNATURE:
        raise ResumeError("This file is not a valid DOCX document.")
    return safe_name, ext, size


def save_upload(file_storage, ext):
    """Save under a random name (never the user-supplied name). Returns stored filename."""
    stored = f"{uuid.uuid4().hex}.{ext}"
    path = os.path.join(current_app.config["UPLOAD_FOLDER"], stored)
    file_storage.save(path)
    return stored


def file_path(stored_filename):
    return os.path.join(current_app.config["UPLOAD_FOLDER"], stored_filename)


def delete_file(stored_filename):
    try:
        os.remove(file_path(stored_filename))
    except FileNotFoundError:
        pass
    except OSError as exc:  # e.g. Windows: file still open in a download; the DB delete must still succeed
        current_app.logger.warning("Could not delete uploaded file %s: %s", stored_filename, exc)


def _clean(text):
    text = text.replace("\x00", " ")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_text_from_pdf(path):
    import pdfplumber
    parts = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages[:15]:
            parts.append(page.extract_text() or "")
    return "\n".join(parts)


def extract_text_from_docx(path):
    import docx
    document = docx.Document(path)
    parts = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells if cell.text.strip()))
    return "\n".join(parts)


def extract_text(stored_filename, ext):
    path = file_path(stored_filename)
    try:
        raw = extract_text_from_pdf(path) if ext == "pdf" else extract_text_from_docx(path)
    except Exception as exc:  # corrupt / encrypted / unsupported internals
        current_app.logger.warning("Resume extraction failed for %s: %s", stored_filename, exc)
        raise ResumeError("We could not read this file. It may be corrupted or password-protected.") from exc
    text = _clean(raw)
    if len(text) < MIN_TEXT_LENGTH:
        raise ResumeError("Very little text could be extracted. Scanned/image-only resumes are not "
                          "supported; please upload a text-based PDF or DOCX.")
    return text[:MAX_TEXT_LENGTH]
