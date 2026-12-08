@echo off
rem Builds the Vitrium VST3 plugin (vst\build\VST3\Release\Vitrium.vst3) and its test host; the SDK's validator runs on it.
rem Needs: Visual Studio 2022 Build Tools (C++), CMake 3.25+, the VST3 SDK (https://github.com/steinbergmedia/vst3sdk, MIT).
rem Set VST3_SDK and CMAKE if they are not in the default places.
setlocal
if "%VST3_SDK%"=="" set VST3_SDK=%USERPROFILE%\Tools\vst3sdk
if "%CMAKE%"=="" set CMAKE=%USERPROFILE%\Tools\cmake\bin\cmake.exe
cd /d "%~dp0"
"%CMAKE%" -S . -B build -G "Visual Studio 17 2022" -A x64 -DVST3_SDK="%VST3_SDK%" || exit /b 1
"%CMAKE%" --build build --config Release --target Vitrium vitrium_testhost -- -m -v:m || exit /b 1
echo Built: %~dp0build\VST3\Release\Vitrium.vst3
