@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Query Trends Dashboard - http://localhost:8766

where node >nul 2>&1
if errorlevel 1 (
  echo [오류] Node.js가 설치되어 있지 않습니다.
  echo https://nodejs.org 에서 LTS 버전을 설치한 뒤 다시 실행하세요.
  pause
  exit /b 1
)

echo.
echo  Query Trends 대시보드 서버 시작 중...
echo  주소: http://localhost:8766
echo  이 창을 닫으면 서버가 종료됩니다.
echo.

start "" "http://localhost:8766"
node server.js
pause
