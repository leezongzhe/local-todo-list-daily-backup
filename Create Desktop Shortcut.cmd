@echo off
title Daymark shortcut setup
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Create Desktop Shortcut.ps1"
if errorlevel 1 (
  echo.
  echo The shortcut could not be created. See the message above.
  pause
)
