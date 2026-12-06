; Atol Beta (studio SZykAI) — dodatki do instalatora bety. Stabilny Atol ma własny wpis autostartu "Atol" — tu go NIE ruszamy.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Atol Beta"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "Atol Beta"
  ${endIf}
!macroend

; zapamiętaj, skąd instalowano, żeby powrót do wydanej wersji mógł skasować ten plik
!macro customInstall
  FileOpen $0 "$INSTDIR\instalator.txt" w
  FileWriteUTF16LE /BOM $0 "$EXEPATH"
  FileClose $0
!macroend
