Write-Host "Installing Tesseract OCR with Vietnamese and English language packs..."

if (Get-Command winget -ErrorAction SilentlyContinue) {
  winget install --id UB-Mannheim.TesseractOCR -e
  Write-Host ""
  Write-Host "If tesseract is not on PATH after install, restart your terminal/IDE."
  Write-Host "Set backend ocr.tesseract-command to the installed tesseract.exe path if needed."
  exit 0
}

Write-Error "winget was not found. Install Tesseract manually from https://github.com/UB-Mannheim/tesseract/wiki"
exit 1
