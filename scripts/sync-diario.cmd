@echo off
REM Sincronização diária: dados do Tabelão Online + material das pastas do Drive.
REM Executado pelo Agendador de Tarefas do Windows (tarefa "Vitrine - Sincronizacao diaria").
cd /d "%~dp0.."
if not exist "data\logs" mkdir "data\logs"
set LOG=data\logs\sync-%date:~-4%-%date:~3,2%-%date:~0,2%.log
echo ==== %date% %time% - inicio ==== >> "%LOG%"
"C:\Program Files\nodejs\node.exe" scripts\sync-tabelao.js >> "%LOG%" 2>&1
echo ---- sync-tabelao terminou com codigo %errorlevel% ---- >> "%LOG%"
"C:\Program Files\nodejs\node.exe" scripts\import-drive.js >> "%LOG%" 2>&1
echo ---- import-drive terminou com codigo %errorlevel% ---- >> "%LOG%"
"C:\Program Files\nodejs\node.exe" scripts\geocode.js >> "%LOG%" 2>&1
echo ==== %date% %time% - fim ==== >> "%LOG%"
