Write-Host "Installing local Whisper speech-to-text dependencies..."

if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  Write-Error "python was not found on PATH. Install Python 3.10+ first."
  exit 1
}

python -m pip install --upgrade pip
python -m pip install -U openai-whisper

if (Get-Command winget -ErrorAction SilentlyContinue) {
  winget install --id Gyan.FFmpeg -e
  Write-Host "FFmpeg install requested. Restart your terminal/IDE if ffmpeg is not detected."
} else {
  Write-Warning "winget was not found. Install FFmpeg manually and add it to PATH."
}

Write-Host "Enable speech.whisper-enabled=true in backend application.yml when ready."
