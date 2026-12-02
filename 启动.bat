@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PORT=8787"
set "PY="
where py >nul 2>nul && set "PY=py"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo 未找到 Python。请安装 Python 3，或在本目录执行任意静态服务器。
  pause
  exit /b 1
)
echo 正在启动：http://127.0.0.1:%PORT%/
start "" "http://127.0.0.1:%PORT%/"
%PY% -m http.server %PORT%
