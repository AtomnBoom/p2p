@echo off
chcp 65001 >nul
title Установка: Децентрализованная образовательная P2P-платформа
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install-P2P-Edu.ps1"
pause
