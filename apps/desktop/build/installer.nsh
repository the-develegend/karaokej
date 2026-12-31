; Karaokej NSIS customizations (included by electron-builder).
; Included in the NSIS header before installer.nsi — LogicLib is not loaded yet.
!include LogicLib.nsh

!macro karaokejFindMainAppProcess RESULT
  ; 0 = process running, 1 = not running (tasklist exit code inverted for nsExec)
  nsExec::ExecToLog '"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""'
  Pop ${RESULT}
  ${If} ${RESULT} == 0
    StrCpy ${RESULT} 0
  ${Else}
    StrCpy ${RESULT} 1
  ${EndIf}
!macroend

!macro karaokejKillMainApp
  System::Call 'kernel32::GetCurrentProcessId() i.r8'
  nsExec::ExecToLog '"$SYSDIR\cmd.exe" /C taskkill /F /T /IM "${APP_EXECUTABLE_FILENAME}" /FI "PID ne $R8"'
!macroend

!macro karaokejPreserveDataAndRemoveInstallDir
  StrCpy $R8 "0"
  StrCpy $R9 "0"
  ${If} ${FileExists} "$INSTDIR\data"
    ClearErrors
    Rename "$INSTDIR\data" "$PLUGINSDIR\karaokej_data_bak"
    ${IfNot} ${Errors}
      StrCpy $R8 "1"
    ${Else}
      DetailPrint "Note: could not move data folder aside; continuing overwrite."
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\demucs-runtime"
    ClearErrors
    Rename "$INSTDIR\demucs-runtime" "$PLUGINSDIR\karaokej_demucs_bak"
    ${IfNot} ${Errors}
      StrCpy $R9 "1"
    ${Else}
      DetailPrint "Note: could not move demucs-runtime aside; continuing overwrite."
    ${EndIf}
  ${EndIf}
  RMDir /r "$INSTDIR"
  CreateDirectory "$INSTDIR"
  ${If} $R8 == "1"
    Rename "$PLUGINSDIR\karaokej_data_bak" "$INSTDIR\data"
  ${EndIf}
  ${If} $R9 == "1"
    Rename "$PLUGINSDIR\karaokej_demucs_bak" "$INSTDIR\demucs-runtime"
  ${EndIf}
!macroend

!macro customInit
  ; Broken prior installs may register an uninstaller path that no longer exists.
  StrCpy $R1 "$INSTDIR\Uninstall Karaokej.exe"
  ${IfNot} ${FileExists} "$R1"
    ReadRegStr $R2 SHELL_CONTEXT "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" UninstallString
    ${If} $R2 != ""
      DetailPrint "Registered uninstaller is missing; clearing stale upgrade metadata."
      DeleteRegKey SHELL_CONTEXT "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}"
      !ifdef UNINSTALL_REGISTRY_KEY_2
        DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY_2}"
      !endif
    ${EndIf}
  ${EndIf}
!macroend

; Default electron-builder check matches ANY process under $INSTDIR via PowerShell (false positives).
!macro customCheckAppRunning
  !insertmacro karaokejFindMainAppProcess $R0
  ${If} $R0 == 0
    ${If} ${isUpdated}
      Sleep 500
      !insertmacro karaokejFindMainAppProcess $R0
      ${If} $R0 != 0
        Goto karaokej_app_check_done
      ${EndIf}
    ${EndIf}
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK karaokejKillRunning
    Quit

    karaokejKillRunning:
    DetailPrint "$(appClosing)"
    !insertmacro karaokejKillMainApp
    Sleep 1000
    !insertmacro karaokejFindMainAppProcess $R0
    ${If} $R0 == 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY karaokejKillRunning
      Quit
    ${EndIf}
  ${EndIf}
  karaokej_app_check_done:
!macroend

; electron-builder upgrade uninstall moves all of $INSTDIR aside, then RMDir /r — data/ would be lost.
!macro customRemoveFiles
  ${If} ${isUpdated}
    ${If} ${FileExists} "$INSTDIR\data"
      ClearErrors
      Rename "$INSTDIR\data" "$PLUGINSDIR\karaokej_data_preserve"
      ${If} ${Errors}
        DetailPrint "Warning: could not move data folder aside during upgrade."
      ${EndIf}
    ${EndIf}
    ${If} ${FileExists} "$INSTDIR\demucs-runtime"
      ClearErrors
      Rename "$INSTDIR\demucs-runtime" "$PLUGINSDIR\karaokej_demucs_preserve"
      ${If} ${Errors}
        DetailPrint "Warning: could not move demucs-runtime aside during upgrade."
      ${EndIf}
    ${EndIf}

    CreateDirectory "$PLUGINSDIR\old-install"
    Push ""
    Call un.atomicRMDir
    Pop $R0

    ${If} $R0 != 0
      DetailPrint "File is busy, aborting: $R0"
      Push ""
      Call un.restoreFiles
      Pop $R0
      ${If} ${FileExists} "$PLUGINSDIR\karaokej_data_preserve"
        Rename "$PLUGINSDIR\karaokej_data_preserve" "$INSTDIR\data"
      ${EndIf}
      ${If} ${FileExists} "$PLUGINSDIR\karaokej_demucs_preserve"
        Rename "$PLUGINSDIR\karaokej_demucs_preserve" "$INSTDIR\demucs-runtime"
      ${EndIf}
      Abort "Can't rename $INSTDIR to $PLUGINSDIR\old-install."
    ${EndIf}

    SetOutPath $TEMP
    RMDir /r $INSTDIR
    CreateDirectory "$INSTDIR"

    ${If} ${FileExists} "$PLUGINSDIR\karaokej_data_preserve"
      Rename "$PLUGINSDIR\karaokej_data_preserve" "$INSTDIR\data"
    ${EndIf}
    ${If} ${FileExists} "$PLUGINSDIR\karaokej_demucs_preserve"
      Rename "$PLUGINSDIR\karaokej_demucs_preserve" "$INSTDIR\demucs-runtime"
    ${EndIf}
  ${Else}
    SetOutPath $TEMP
    RMDir /r $INSTDIR
  ${EndIf}
!macroend

!macro customUnInstallCheck
  ${If} $R0 != 0
    DetailPrint "Previous uninstaller exited with code $R0; forcing clean overwrite."
    !insertmacro karaokejKillMainApp
    Sleep 1000
    !insertmacro karaokejPreserveDataAndRemoveInstallDir
  ${EndIf}
  ClearErrors
!macroend

!macro customUnInstallCheckCurrentUser
  !insertmacro customUnInstallCheck
!macroend

!macro customInstall
  ; python.exe alone is not enough: a failed download can leave a partial embed runtime.
  ${IfNot} ${FileExists} "$INSTDIR\demucs-runtime\karaokej-demucs.ok"
    IfFileExists "$INSTDIR\resources\install-demucs.ps1" 0 demucsSkip
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Download Demucs for AI vocal removal?$\n$\nThis downloads about 2 GB (CPU-only) and needs internet. Works offline after install. You can skip and use the app without AI vocal removal; re-run this setup later to add Demucs." IDNO demucsSkip
    DetailPrint "Downloading and installing Demucs (this may take several minutes)..."
    nsExec::ExecToLog 'powershell -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\install-demucs.ps1" -TargetDir "$INSTDIR\demucs-runtime"'
    Pop $0
    ${If} $0 != 0
      MessageBox MB_OK|MB_ICONEXCLAMATION "Demucs installation failed (exit $0). See demucs-install.log next to Karaokej.exe. Re-run Karaokej Setup to try again."
    ${EndIf}
  demucsSkip:
  ${EndIf}
!macroend
