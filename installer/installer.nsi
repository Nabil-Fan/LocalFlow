; Installer LocalFlow (NSIS, Unicode, per-pengguna, tanpa UAC/Administrator)
Unicode true
!define APP "LocalFlow"
!define VERSION "1.0.0"
!define AUMID "id.localflow.app"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP}"
!define SRC "..\release\win-unpacked"

Name "${APP}"
OutFile "..\release\LocalFlow-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
InstallDirRegKey HKCU "Software\${APP}" "InstallDir"
RequestExecutionLevel user
!ifndef COMP
  !define COMP "lzma"
!endif
SetCompressor /SOLID ${COMP}
BrandingText "${APP} ${VERSION}"
ShowInstDetails nevershow

!addplugindir "/root/.cache/electron-builder/nsis-resources-3.4.1/nsis-resources-3.4.1-2jx2y/plugins/x86-unicode"
!include "MUI2.nsh"
!include "FileFunc.nsh"
!define MUI_ICON "..\build\icon.ico"
!define MUI_UNICON "..\build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\LocalFlow.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Jalankan ${APP}"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Indonesian"
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ; tutup instance lama agar berkas bisa ditimpa
  nsExec::Exec 'taskkill /F /IM LocalFlow.exe'
  Pop $0
FunctionEnd

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  File "..\build\icon.ico"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateShortCut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\LocalFlow.exe" "" "$INSTDIR\icon.ico" 0
  WinShell::SetLnkAUMI "$SMPROGRAMS\${APP}.lnk" "${AUMID}"
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\LocalFlow.exe" "" "$INSTDIR\icon.ico" 0
  WinShell::SetLnkAUMI "$DESKTOP\${APP}.lnk" "${AUMID}"

  WriteRegStr HKCU "Software\${APP}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM LocalFlow.exe'
  Pop $0
  Sleep 600
  ; hapus auto-start (HKCU\...\Run) yang dibuat aplikasi
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "LocalFlow"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.LocalFlow"
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete "$DESKTOP\${APP}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
  DeleteRegKey HKCU "Software\${APP}"
  ; Catatan: data pengguna di %AppData%\LocalFlow sengaja TIDAK dihapus.
SectionEnd
