@echo off
rem Installs the Underlay extension for the current user (Illustrator: Window > Extensions > Underlay).
rem It's unsigned, so this also turns on CEP's PlayerDebugMode, which lets Adobe apps load unsigned extensions.
setlocal
set "SRC=%~dp0extension"
set "DEST=%APPDATA%\Adobe\CEP\extensions\com.gridtool"
if not exist "%SRC%\CSXS\manifest.xml" goto nofiles

robocopy "%SRC%" "%DEST%" /MIR /R:2 /W:1 >nul
if errorlevel 8 goto failed
for %%v in (9 10 11 12 13) do reg add "HKCU\Software\Adobe\CSXS.%%v" /v PlayerDebugMode /t REG_SZ /d 1 /f >nul || goto failed

echo Installed to "%DEST%"
echo Restart Illustrator, then open Window - Extensions - Underlay.
pause
exit /b 0

:nofiles
echo The "extension" folder isn't next to this file.
echo Right-click the zip, choose Extract All, then run install.bat from the extracted folder.
pause
exit /b 1

:failed
echo Underlay couldn't be installed. Close Illustrator and try again.
pause
exit /b 1
