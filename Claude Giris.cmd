@echo off
title Claude giris
rem Ajan Ofisi'nin gorev gonderebilmesi icin Claude komut satirina bir kere giris yapilir.
for /f "delims=" %%i in ('dir /b /s /o-d "%LOCALAPPDATA%\Claude-Data\claude.exe" 2^>nul') do (set "CLAUDE=%%i" & goto found)
echo claude.exe bulunamadi.
pause
exit /b
:found
echo Acilan pencerede /login yazip Enter'a bas, tarayicida onayla, sonra /exit yaz.
"%CLAUDE%"
