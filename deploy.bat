@echo off

if "%~1" == "" (
    echo Usage: deploy.bat "Description of the deployment"
    exit /b 1
)

call npm run build || exit /b 1
git add . || exit /b 1
git commit -m "%~1" || exit /b 1
git push origin main
