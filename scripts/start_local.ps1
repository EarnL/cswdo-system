# Start only the local development backend, independently of Windows' DEBUG variable.
$projectRoot = Split-Path -Parent $PSScriptRoot
$pythonPath = Join-Path $projectRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw 'The project virtual environment is missing. Create .venv and install requirements.txt first.'
}
$previousDebug = $env:DEBUG
Push-Location $projectRoot
try {
    $env:DEBUG = 'True'
    & $pythonPath manage.py runserver 127.0.0.1:8000
} finally {
    $env:DEBUG = $previousDebug
    Pop-Location
}
