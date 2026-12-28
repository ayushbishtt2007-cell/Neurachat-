@echo off
title Setup NeuraChat Custom URL
echo ===================================================================
echo               Setting up Custom URL: neurachat.local
echo ===================================================================
echo.
echo Requesting administrator privileges to update Windows hosts...

powershell -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"%~dp0scripts\set_custom_url.ps1\"'"

echo.
echo ===================================================================
echo Check the popup window. If you clicked 'Yes', your URL is ready!
echo URL: http://neurachat.local:8080
echo ===================================================================
echo.
pause
