@echo off
rem Starts the superkeyboard runner. Leave this window open; it waits for approved tasks.
chcp 65001 >nul
set PYTHONUTF8=1
title superkeyboard pipeline
uv run --script "%~dp0pipeline.py" %*
echo.
pause
