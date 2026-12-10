; PC Stats installer hooks (NSIS, Tauri 2).
; Uninstall removes the "start with Windows" entry. User data in %APPDATA%\app.pcstats.desktop stays.

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "PC Stats"
!macroend
