@echo off
setlocal
chcp 65001 >nul
title Quorum 多角色投研分析終端
cd /d "%~dp0"

echo.
echo  ============================================
echo    Quorum 多角色投研分析終端  一鍵啟動
echo  ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  [錯誤] 找不到 Node.js，請先安裝 Node.js 20 以上版本：
  echo         https://nodejs.org/
  echo.
  pause
  exit /b 1
)

set "NODE_VER="
set "NODE_MAJOR="
for /f "delims=" %%v in ('node -p "process.versions.node" 2^>nul') do set "NODE_VER=%%v"
for /f "delims=." %%m in ("%NODE_VER%") do set "NODE_MAJOR=%%m"
if not defined NODE_MAJOR (
  echo  [錯誤] 無法讀取 Node.js 版本，請確認 Node.js 安裝是否正常。
  echo.
  pause
  exit /b 1
)
if %NODE_MAJOR% LSS 20 (
  echo  [錯誤] 目前 Node.js 版本為 v%NODE_VER%，本程式需要 Node.js 20 以上版本。
  echo         請至 https://nodejs.org/ 更新後再試。
  echo.
  pause
  exit /b 1
)
echo  [檢查] Node.js v%NODE_VER% OK

where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo  [錯誤] 找不到 npm.cmd，請確認 Node.js 安裝完整。
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\.bin\next.cmd" (
  echo  [1/3] 首次執行或依賴不完整：安裝依賴中，請稍候...
  call npm.cmd install
  if errorlevel 1 (
    echo.
    echo  [錯誤] 依賴安裝失敗，請檢查網路連線後重試。
    echo.
    pause
    exit /b 1
  )
) else (
  echo  [1/3] 依賴套件已就緒。
)

set "APP_PORT="
for /f "delims=" %%p in ('node -e "var n=require('net');(function c(p){if(p>3020){process.exit(1)}var s=n.createServer();s.once('error',function(){c(p+1)});s.listen(p,function(){s.close(function(){console.log(p)})})})(3000)" 2^>nul') do set "APP_PORT=%%p"
if not defined APP_PORT set "APP_PORT=3000"
set "APP_URL=http://localhost:%APP_PORT%"

if not "%APP_PORT%"=="3000" (
  echo  [提示] Port 3000 已被占用，將改用連接埠 %APP_PORT%。
)

if /i "%~1"=="--prod" (
  echo  [2/3] 建置生產版本中...
  call npm.cmd run build
  if errorlevel 1 (
    echo.
    echo  [錯誤] 生產建置失敗，請查看上方錯誤訊息。
    echo.
    pause
    exit /b 1
  )
  echo  [3/3] 啟動生產伺服器...
) else (
  echo  [2/3] 啟動開發伺服器...
)

echo  啟動網址：%APP_URL%
echo  待伺服器就緒後將自動開啟瀏覽器（按 Ctrl+C 或關閉視窗可停止）。
echo.

start "" /b node -e "var http=require('http'),cp=require('child_process'),port=Number(process.argv[1]),url='http://localhost:'+port,tries=0;(function poll(){tries++;var req=http.get({hostname:'127.0.0.1',port:port,path:'/',timeout:2000},function(res){res.resume();cp.execFile('cmd.exe',['/c','start','',url],function(){process.exit(0)})});req.on('error',function(){if(tries<90){setTimeout(poll,500)}else{process.exit(0)}});req.on('timeout',function(){req.destroy()})})()" %APP_PORT% <nul >nul 2>nul

if /i "%~1"=="--prod" (
  call npm.cmd run start -- -p %APP_PORT%
) else (
  call npm.cmd run dev -- -p %APP_PORT%
)
set "SERVER_EXIT=%errorlevel%"

echo.
if not "%SERVER_EXIT%"=="0" (
  echo  [錯誤] 伺服器異常停止（錯誤代碼 %SERVER_EXIT%）。
) else (
  echo  伺服器已停止。
)
pause
exit /b %SERVER_EXIT%
