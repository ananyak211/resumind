# Resumind document service (PRD 16.1). LibreOffice headless does the DOCX -> PDF conversion;
# there is no reliable pure-Python equivalent that preserves the original DOCX's formatting.
FROM python:3.12-slim

# soffice pulls in a large dependency tree (fonts, X11 libs) even headless; libreoffice-writer
# is enough for DOCX -> PDF and keeps the image smaller than the full libreoffice meta-package.
RUN apt-get update && apt-get install -y --no-install-recommends \
    libreoffice-writer \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY pyproject.toml ./
RUN pip install --no-cache-dir uv && uv pip install --system --no-cache .

COPY app ./app

EXPOSE 8001

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
