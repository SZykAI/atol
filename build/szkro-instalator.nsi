; SZkrO 1.0 (beta) dla Atola — studio SZykAI. Mały instalator: sprawdza, czy jest Atol 4.4 lub nowszy, i uruchamia go
; z --pobierz-szkro. Pobieraniem (z wznawianiem i sprawdzaniem plików) i podłączeniem zajmuje się sam Atol.
; Budowanie:  makensis /INPUTCHARSET UTF8 build\szkro-instalator.nsi   → dist\SZkrO-Instalator.exe
Unicode true
!include LogicLib.nsh

Name "SZkrO dla Atola"
Caption "SZkrO dla Atola"
OutFile "..\dist\SZkrO-Instalator.exe"
Icon "icon.ico"
RequestExecutionLevel user
SilentInstall silent

VIProductVersion "1.0.0.0"
VIAddVersionKey /LANG=1045 "ProductName" "SZkrO dla Atola"
VIAddVersionKey /LANG=1045 "CompanyName" "studio SZykAI"
VIAddVersionKey /LANG=1045 "FileDescription" "Instalator SZkrO 1.0 (beta) dla Atola"
VIAddVersionKey /LANG=1045 "FileVersion" "1.0.0"
VIAddVersionKey /LANG=1045 "ProductVersion" "1.0.0"
VIAddVersionKey /LANG=1045 "LegalCopyright" "© 2026 studio SZykAI"

Section
  StrCpy $0 "$LOCALAPPDATA\Programs\wyspa\Atol.exe"
  ${IfNot} ${FileExists} "$0"
    MessageBox MB_YESNO|MB_ICONINFORMATION "SZkrO działa w aplikacji Atol, a nie widzę jej na tym komputerze.$\n$\nNajpierw zainstaluj Atola (4.4 lub nowszego), potem uruchom ten instalator jeszcze raz.$\n$\nOtworzyć stronę pobierania Atola?" /SD IDNO IDNO koniec
    ExecShell "open" "https://szykai.pages.dev/projects/atol/"
    Goto koniec
  ${EndIf}

  GetDLLVersion "$0" $1 $2
  IntOp $3 $1 >> 16
  IntOp $4 $1 & 0xFFFF
  IntOp $5 $3 * 1000
  IntOp $5 $5 + $4
  ${If} $5 < 4004
    MessageBox MB_OK|MB_ICONINFORMATION "Masz Atola w wersji $3.$4, a SZkrO potrzebuje 4.4 lub nowszej.$\n$\nZaktualizuj Atola (Ustawienia → O aplikacji → Sprawdź aktualizacje) i uruchom ten instalator jeszcze raz." /SD IDOK
    Goto koniec
  ${EndIf}

  MessageBox MB_OKCANCEL|MB_ICONINFORMATION "Atol pobierze teraz SZkrO 1.0 (beta), ok. 3,4 GB, i sam go podłączy. Postęp zobaczysz w ustawieniach Atola.$\n$\nPotrzeba ok. 4 GB wolnego miejsca i najlepiej 8 GB RAM. To mały model, więc potrafi się mylić.$\n$\nModel bazuje na Bielik 4.5B v3.0 Instruct (SpeakLeash, ACK Cyfronet AGH), licencja Apache 2.0." /SD IDOK IDCANCEL koniec
  Exec '"$0" --pobierz-szkro'
  koniec:
SectionEnd
