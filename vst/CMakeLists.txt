# Vitrium VST3 plugin (a bridge to the running Vitrium app) and a small test host.
# Build (see vst/build.cmd): cmake -S vst -B vst/build -G "Visual Studio 17 2022" -A x64 -DVST3_SDK=<path to vst3sdk>
#                            cmake --build vst/build --config Release
# Result: vst/build/VST3/Release/Vitrium.vst3 (a folder, the VST3 bundle format).
cmake_minimum_required(VERSION 3.25.0)

set(VST3_SDK "$ENV{USERPROFILE}/Tools/vst3sdk" CACHE PATH "Steinberg VST3 SDK (MIT licence) - https://github.com/steinbergmedia/vst3sdk")
set(SMTG_ENABLE_VST3_PLUGIN_EXAMPLES OFF CACHE BOOL "" FORCE)
set(SMTG_ENABLE_VST3_HOSTING_EXAMPLES ON CACHE BOOL "" FORCE)  # the validator runs on our plugin after each build
set(SMTG_ENABLE_VSTGUI_SUPPORT OFF CACHE BOOL "" FORCE)        # no own editor: the Vitrium window is the editor
set(SMTG_CREATE_PLUGIN_LINK OFF CACHE BOOL "" FORCE)           # no link into Program Files (needs admin)
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")  # no VC++ runtime needed on the user's PC

project(VitriumVST3 VERSION 1.1.0)

add_subdirectory(${VST3_SDK} ${PROJECT_BINARY_DIR}/vst3sdk)
smtg_enable_vst3_sdk()

smtg_add_vst3plugin(Vitrium
    source/vitrium.cpp
    source/bridge.h
    ${VST3_SDK}/public.sdk/source/vst/vstsinglecomponenteffect.cpp
)
target_compile_features(Vitrium PUBLIC cxx_std_17)
target_link_libraries(Vitrium PRIVATE sdk)

# test host: loads a .vst3 like a DAW and runs raw float32 audio through it (tests/test_vst.mjs)
add_executable(vitrium_testhost
    testhost/testhost.cpp
    ${VST3_SDK}/public.sdk/source/vst/hosting/plugprovider.cpp
    ${VST3_SDK}/public.sdk/source/vst/hosting/module_win32.cpp
)
target_compile_features(vitrium_testhost PUBLIC cxx_std_17)
target_link_libraries(vitrium_testhost PRIVATE sdk_hosting)
