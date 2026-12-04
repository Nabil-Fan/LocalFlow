; LocalFlow portable: satu .exe. Diekstrak sekali ke %LOCALAPPDATA%\LocalFlow-Portable\<versi>, lalu hanya dijalankan.
; Data pengguna disimpan di folder LocalFlowData di samping file .exe ini.
Unicode true
!define VERSION "1.0.0"
!ifndef COMP
  !define COMP "lzma"
!endif
Name "LocalFlow"
OutFile "..\release\LocalFlow-${VERSION}-portable.exe"
Icon "..\build\icon.ico"
RequestExecutionLevel user
SilentInstall silent
SetCompressor /SOLID ${COMP}
!include "FileFunc.nsh"
!insertmacro GetParameters

Section
  StrCpy $0 "$LOCALAPPDATA\LocalFlow-Portable\${VERSION}"
  IfFileExists "$0\.complete" launch
  nsExec::Exec 'taskkill /F /IM LocalFlow.exe'
  RMDir /r "$0"
  SetOutPath "$0"
  File /r "..\release\win-unpacked\*.*"
  FileOpen $1 "$0\.complete" w
  FileClose $1
launch:
  System::Call 'Kernel32::SetEnvironmentVariable(t "PORTABLE_EXECUTABLE_FILE", t "$EXEPATH")i'
  System::Call 'Kernel32::SetEnvironmentVariable(t "PORTABLE_EXECUTABLE_DIR", t "$EXEDIR")i'
  ${GetParameters} $2
  SetOutPath "$0"
  Exec '"$0\LocalFlow.exe" $2'
SectionEnd
