; A setup that only shows PDFBrick's card and is then busy for 12 seconds, answering nothing, as while it unpacks.
; CONTROL: the window made on the busy thread instead, as the card was before: it must be seen to stop answering, or the
; check says nothing (check.ps1).
Unicode true
; as the real setup (installer.nsi), so the card is drawn at this screen's scale
ManifestDPIAware true
ManifestDPIAwareness PerMonitorV2
!include LogicLib.nsh
!include MUI2.nsh
Name "PDFBrick card check"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$TEMP"
!define MAINBINARYNAME "pdfbrick"
!define UNINSTKEY "Software\PDFBrick card check"
!define VERSION "0"
Var PdfbrickCard
!include "${__FILEDIR__}\..\hooks.nsh"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_LANGUAGE English
Function .onInit
  StrCpy $PdfbrickCard 1
  SetSilent silent
  !ifdef CONTROL
    System::Call 'user32::CreateWindowExW(i 0x88, w "STATIC", w "PDFBrick setup", i 0x9000000E, i 10, i 10, i 440, i 150, p 0, p 0, p 0, p 0) p .r0'
  !else
    !insertmacro PDFBRICK_CARD_SHOW "install"
  !endif
FunctionEnd
Section
  Sleep 3000
  !ifndef CONTROL
    !insertmacro PDFBRICK_CARD_STEP 2
  !endif
  Sleep 3000
  !ifndef CONTROL
    !insertmacro PDFBRICK_CARD_STEP 3
  !endif
  Sleep 6000
SectionEnd
Function .onInstSuccess
  !ifndef CONTROL
    !insertmacro PDFBRICK_CARD_HIDE
  !endif
FunctionEnd
