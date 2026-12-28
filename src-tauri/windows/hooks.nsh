; PDFBrick's installer hooks, included by its installer template (installer.nsi) near the top.

; ---------------------------------------------------------------- the setup card (instead of the wizard)
; Pictures made by make_card.py into card/ before the build (the Windows build runs it): one per step and screen scale.
!define PDFBRICK_CARDS "${__FILEDIR__}\card"
Var PdfbrickCardWnd

; The pictures for this screen's scale, one per step.
!macro PDFBRICK_CARD_FILES kind pct
  File "/oname=$PLUGINSDIR\card1.bmp" "${PDFBRICK_CARDS}\${kind}1-${pct}.bmp"
  File "/oname=$PLUGINSDIR\card2.bmp" "${PDFBRICK_CARDS}\${kind}2-${pct}.bmp"
  File "/oname=$PLUGINSDIR\card3.bmp" "${PDFBRICK_CARDS}\${kind}3-${pct}.bmp"
  !if "${kind}" == "install"
    File "/oname=$PLUGINSDIR\card4.bmp" "${PDFBRICK_CARDS}\${kind}4-${pct}.bmp"
  !endif
!macroend

; The setup goes on to step n: the card shows the steps before it ticked and this one as being done (the steps and their
; words are in make_card.py). Each is put where that work really starts (installer.nsi). Nothing without the card.
!macro PDFBRICK_CARD_STEP n
  ${If} $PdfbrickCardWnd != ""
  ${AndIf} $PdfbrickCardWnd != 0
    Push $0
    Push $1
    System::Call 'user32::FindWindowExW(p $PdfbrickCardWnd, p 0, w "Static", p 0) p .r0'
    System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\card${n}.bmp", i 0, i 0, i 0, i 0x10) p .r1'
    ${If} $1 != 0
      ; STM_SETIMAGE gives back the picture before it, which is let go
      System::Call 'user32::SendMessageW(p r0, i 0x172, p 0, p r1) p .r1'
      System::Call 'gdi32::DeleteObject(p r1)'
    ${EndIf}
    Pop $1
    Pop $0
  ${EndIf}
!macroend

; Shows the card, centred on the main screen, on top, with no taskbar button: a window holding the picture for this
; screen's scale, its corners rounded by a window region. kind: install or remove.
; The window is Banner's (a plugin that comes with NSIS), which has a thread of its own. A quiet setup unpacks on its one
; thread and answers nothing meanwhile: a window made there is "not responding" to Windows after five seconds, which
; then offers to close the setup half way. Banner::destroy must run before the setup ends (PDFBRICK_CARD_HIDE).
; windows/card-check asks a real Windows whether the card answers while the setup is busy.
!macro PDFBRICK_CARD_SHOW kind
  InitPluginsDir
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8
  ; the screen's scale: 96 dpi is 100 %
  System::Call 'user32::GetDC(p 0) p .r1'
  System::Call 'gdi32::GetDeviceCaps(p r1, i 88) i .r0'
  System::Call 'user32::ReleaseDC(p 0, p r1)'
  StrCpy $2 "100"
  StrCpy $3 440
  StrCpy $4 200
  IntCmp $0 112 0 +4 0
    StrCpy $2 "125"
    StrCpy $3 550
    StrCpy $4 250
  IntCmp $0 136 0 +4 0
    StrCpy $2 "150"
    StrCpy $3 660
    StrCpy $4 300
  IntCmp $0 168 0 +4 0
    StrCpy $2 "200"
    StrCpy $3 880
    StrCpy $4 400
  ${If} $2 = 100
    !insertmacro PDFBRICK_CARD_FILES "${kind}" 100
  ${ElseIf} $2 = 125
    !insertmacro PDFBRICK_CARD_FILES "${kind}" 125
  ${ElseIf} $2 = 150
    !insertmacro PDFBRICK_CARD_FILES "${kind}" 150
  ${Else}
    !insertmacro PDFBRICK_CARD_FILES "${kind}" 200
  ${EndIf}
  System::Call 'user32::GetSystemMetrics(i 0) i .r5'
  System::Call 'user32::GetSystemMetrics(i 1) i .r6'
  IntOp $5 $5 - $3
  IntOp $5 $5 / 2
  IntOp $6 $6 - $4
  IntOp $6 $6 / 2
  ; (a space: with no text at all it says "Please wait while Setup is loading...")
  Banner::show " "
  Banner::getWindow
  Pop $7
  ; out of sight at once (SW_HIDE) until the picture is in it: it comes up small, with NSIS's icon
  System::Call 'user32::ShowWindow(p r7, i 0)'
  StrCpy $PdfbrickCardWnd $7
  ${If} $7 != 0
    System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\card1.bmp", i 0, i 0, i 0, i 0x10) p .r8'
    System::Call 'user32::SetWindowTextW(p r7, w "PDFBrick setup")'
    ; WS_POPUP | WS_DISABLED (nothing on it to click, and Alt+F4 does not take it away);
    ; WS_EX_TOPMOST | WS_EX_TOOLWINDOW
    System::Call 'user32::SetWindowLongW(p r7, i -16, i 0x88000000)'
    System::Call 'user32::SetWindowLongW(p r7, i -20, i 0x88)'
    ; its one line of text becomes the picture: WS_CHILD | WS_VISIBLE | SS_BITMAP, then STM_SETIMAGE
    System::Call 'user32::FindWindowExW(p r7, p 0, w "Static", p 0) p .r0'
    System::Call 'user32::SetWindowLongW(p r0, i -16, i 0x5000000E)'
    System::Call 'user32::MoveWindow(p r0, i 0, i 0, i r3, i r4, i 0)'
    System::Call 'user32::SendMessageW(p r0, i 0x172, p 0, p r8)'
    ; Banner's window also holds NSIS's icon and "Please wait while Setup is loading...": hidden (SW_HIDE), or they
    ; lie over the picture
    StrCpy $1 $0
    ${Do}
      System::Call 'user32::FindWindowExW(p r7, p r1, p 0, p 0) p .r1'
      ${If} $1 = 0
        ${Break}
      ${EndIf}
      System::Call 'user32::ShowWindow(p r1, i 0)'
    ${Loop}
    ; HWND_TOPMOST; SWP_NOACTIVATE | SWP_FRAMECHANGED
    System::Call 'user32::SetWindowPos(p r7, p -1, i r5, i r6, i r3, i r4, i 0x30)'
    IntOp $0 $3 + 1
    IntOp $1 $4 + 1
    IntOp $2 $3 / 16
    System::Call 'gdi32::CreateRoundRectRgn(i 0, i 0, i r0, i r1, i r2, i r2) p .r8'
    System::Call 'user32::SetWindowRgn(p r7, p r8, i 1)'
    ; SW_SHOWNA: all dressed, shown without taking the keyboard
    System::Call 'user32::ShowWindow(p r7, i 8)'
    System::Call 'user32::InvalidateRect(p r7, p 0, i 1)'
    System::Call 'user32::FindWindowExW(p r7, p 0, w "Static", p 0) p .r0'
    System::Call 'user32::InvalidateRect(p r0, p 0, i 1)'
  ${EndIf}
  Pop $8
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro PDFBRICK_CARD_HIDE
  ${If} $PdfbrickCardWnd != ""
    Banner::destroy
    StrCpy $PdfbrickCardWnd ""
  ${EndIf}
!macroend

; Whether PDFBrick's window is open: $0 is 0 when it is, as FindProcessCurrentUser answers (R5C-04).
; The same pdfbrick.exe also runs with no window: "pdfbrick mcp", which an AI app on this PC keeps running, and
; command-line runs. Counting those as "PDFBrick is open" asked the person to close a window that was not there, and
; silent and Store updates quit with 1618 every time. The window (also when hidden in the tray, where it may hold
; unsaved work) holds a named mutex, Local\PDFBrick.Window (window_mark in src-tauri/src/main.rs); with none, the
; helpers left are ended here, as they keep nothing.
; Only when the copy installed now makes that mark: this installer writes WindowMark = its version beside
; DisplayVersion (NSIS_HOOK_POSTINSTALL). An older copy, or one an older installer put back, makes no mark, and any
; pdfbrick.exe then counts as open, as before.
!macro PDFBRICK_FIND_APP
  Push $1
  ReadRegStr $0 SHCTX "${UNINSTKEY}" "WindowMark"
  ReadRegStr $1 SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${If} $0 != ""
  ${AndIf} $0 == $1
    ; SYNCHRONIZE (0x00100000): only to see whether it is there
    System::Call 'kernel32::OpenMutexW(i 0x00100000, i 0, w "Local\PDFBrick.Window") p.r0'
    ${If} $0 != 0
      System::Call 'kernel32::CloseHandle(p r0)'
      StrCpy $0 0
    ${Else}
      nsis_tauri_utils::KillProcessCurrentUser "${MAINBINARYNAME}.exe"
      Pop $0
      ; (a moment for Windows to let go of the program file, as Tauri's own check waits)
      Sleep 500
      StrCpy $0 1
    ${EndIf}
  ${Else}
    nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
    Pop $0
  ${EndIf}
  Pop $1
!macroend

; Behind the card a running PDFBrick would be closed without asking (Tauri's quiet mode does that), losing unsaved
; work: it is asked here first, and nothing goes on until PDFBrick is closed or the person cancels.
!macro PDFBRICK_WAIT_FOR_APP verb
  ${If} $PdfbrickCard = 1
    Push $0
    ${Do}
      !insertmacro PDFBRICK_FIND_APP
      ${If} $0 <> 0
        ${Break}
      ${EndIf}
      ; the card steps aside for the question (SW_HIDE) and comes back after Retry (SW_SHOWNA)
      System::Call 'user32::ShowWindow(p $PdfbrickCardWnd, i 0)'
      ; no /SD: behind the card the installer runs silent, and a silent default answered Cancel at once, so the setup
      ; opened and closed with PDFBrick open; the card is a person at the screen, who must see the question
      MessageBox MB_ICONINFORMATION|MB_RETRYCANCEL|MB_TOPMOST "PDFBrick is open.$\n$\nSave your work and close PDFBrick, then press Retry to ${verb}.$\n$\nNo window? It is in the tray by the clock: right-click its icon and choose Quit PDFBrick." IDRETRY +3
      Pop $0
      Abort
      System::Call 'user32::ShowWindow(p $PdfbrickCardWnd, i 8)'
    ${Loop}
    Pop $0
  ${Else}
    ; silent, passive and update runs (/S, /P, /UPDATE) have nobody to ask: with PDFBrick open they change nothing and
    ; stop, with the exit code deployment tools know as "busy, try again later" (1618)
    Push $0
    !insertmacro PDFBRICK_FIND_APP
    ${If} $0 = 0
      ${If} ${Silent}
        !insertmacro WriteErrorToConsole "PDFBrick is open. Close it, then run this again to ${verb}."
      ${EndIf}
      SetErrorLevel 1618
      Pop $0
      Quit
    ${EndIf}
    Pop $0
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; an install over a copy from before 0.8.1 drops the key kept under the old publisher name ("github")
  DeleteRegKey HKCU "Software\github\PDFBrick"
  DeleteRegKey /ifempty HKCU "Software\github"
  !insertmacro PDFBRICK_WAIT_FOR_APP "carry on installing"
!macroend

; After an install or update: the files already offered to PDFBrick (PDF, Word, PowerPoint, Excel, CSV, Markdown,
; SQLite and its own projects) get their own icons
; (installed in filetypes; the app writes the same at each start, reader::file_icon in src-tauri/src/files.rs), and
; Explorer is told, so it does not keep showing the old ones.
!macro NSIS_HOOK_POSTINSTALL
  Push $0
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.docx" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.docx\DefaultIcon" "" '"$INSTDIR\filetypes\docx.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.pptx" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.pptx\DefaultIcon" "" '"$INSTDIR\filetypes\pptx.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.xlsx" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.xlsx\DefaultIcon" "" '"$INSTDIR\filetypes\xlsx.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.xlsm" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.xlsm\DefaultIcon" "" '"$INSTDIR\filetypes\xlsx.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.pdf" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.pdf\DefaultIcon" "" '"$INSTDIR\filetypes\pdf.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.csv" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.csv\DefaultIcon" "" '"$INSTDIR\filetypes\csv.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.md" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.md\DefaultIcon" "" '"$INSTDIR\filetypes\md.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.sqlite" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.sqlite\DefaultIcon" "" '"$INSTDIR\filetypes\db.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.sqlite3" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.sqlite3\DefaultIcon" "" '"$INSTDIR\filetypes\db.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.db3" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.db3\DefaultIcon" "" '"$INSTDIR\filetypes\db.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.brick" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.brick\DefaultIcon" "" '"$INSTDIR\filetypes\brick.ico",0'
  ReadRegStr $0 HKCU "Software\Classes\PDFBrick.brickweb" ""
  StrCmp $0 "" +2 0
  WriteRegStr HKCU "Software\Classes\PDFBrick.brickweb\DefaultIcon" "" '"$INSTDIR\filetypes\brick.ico",0'
  Pop $0
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ; the copy installed now marks its window, so the next setup can tell it from the windowless helpers (PDFBRICK_FIND_APP)
  WriteRegStr SHCTX "${UNINSTKEY}" "WindowMark" "${VERSION}"
!macroend

; Removes the right-click menu entries PDFBrick added for this user.
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro PDFBRICK_WAIT_FOR_APP "carry on removing it"
  ; PDFBrick as a PDF reader (Open with, Default apps)
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "PDFBrick.pdf"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.pdf"
  ; Word, PowerPoint, Excel, CSV, Markdown, SQLite and project files (BACKUP_OPENS in src-tauri/src/files.rs; checked by the_uninstaller_removes_every_open_with_entry)
  DeleteRegValue HKCU "Software\Classes\.docx\OpenWithProgids" "PDFBrick.docx"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.docx"
  DeleteRegValue HKCU "Software\Classes\.pptx\OpenWithProgids" "PDFBrick.pptx"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.pptx"
  DeleteRegValue HKCU "Software\Classes\.xlsx\OpenWithProgids" "PDFBrick.xlsx"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.xlsx"
  DeleteRegValue HKCU "Software\Classes\.xlsm\OpenWithProgids" "PDFBrick.xlsm"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.xlsm"
  DeleteRegValue HKCU "Software\Classes\.csv\OpenWithProgids" "PDFBrick.csv"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.csv"
  DeleteRegValue HKCU "Software\Classes\.md\OpenWithProgids" "PDFBrick.md"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.md"
  DeleteRegValue HKCU "Software\Classes\.sqlite\OpenWithProgids" "PDFBrick.sqlite"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.sqlite"
  DeleteRegValue HKCU "Software\Classes\.sqlite3\OpenWithProgids" "PDFBrick.sqlite3"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.sqlite3"
  DeleteRegValue HKCU "Software\Classes\.db3\OpenWithProgids" "PDFBrick.db3"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.db3"
  DeleteRegValue HKCU "Software\Classes\.brick\OpenWithProgids" "PDFBrick.brick"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.brick"
  ; .brick is PDFBrick's own kind of file: its default goes with it
  DeleteRegValue HKCU "Software\Classes\.brick" ""
  DeleteRegValue HKCU "Software\Classes\.brickweb\OpenWithProgids" "PDFBrick.brickweb"
  DeleteRegKey HKCU "Software\Classes\PDFBrick.brickweb"
  DeleteRegValue HKCU "Software\Classes\.brickweb" ""
  DeleteRegValue HKCU "Software\RegisteredApplications" "PDFBrick"
  DeleteRegKey HKCU "Software\PDFBrick\Capabilities"
  DeleteRegKey /ifempty HKCU "Software\PDFBrick"
  ; Explorer forgets the icons it showed for those files (SHCNE_ASSOCCHANGED)
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ; One line for every type the app adds a menu entry for (OPENS, COMBINES, CONVERTS in src-tauri/src/files.rs);
  ; the test the_uninstaller_removes_every_menu_entry checks this list against those.
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.docx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pptx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsm\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.csv\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tsv\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.md\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.markdown\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.json\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.vsdx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pcap\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pcapng\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cap\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.brick\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.brickweb\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ics\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.vcf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.epub\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mobi\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.azw\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.azw3\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.prc\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.eml\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mbox\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.html\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.htm\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xhtml\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mhtml\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mht\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.opml\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ged\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cbz\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ofx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.qfx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.qif\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.camt\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.camt053\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gpx\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.kml\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.geojson\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bib\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ris\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.fasta\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.fa\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.fna\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.faa\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ffn\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sav\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.zsav\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dta\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.srt\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.vtt\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.stl\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.obj\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.glb\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dxf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dcm\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dicom\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.psd\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.psb\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cr2\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cr3\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.nef\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.nrw\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.arw\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.srf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sr2\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dng\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.orf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.rw2\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.raf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pef\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.srw\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.3fr\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.iiq\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.erf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.kdc\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mrw\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.x3f\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ipynb\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.parquet\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sqlite\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sqlite3\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.db3\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.har\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.graphml\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.wacz\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.warc\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gexf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.drawio\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dio\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.excalidraw\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.svg\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mmd\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mermaid\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ico\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.rtf\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.odt\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ods\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.heic\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.heif\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.hif\shell\PDFBrick.open"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PDFBrick.combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PDFBrick.combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PDFBrick.combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PDFBrick.combine"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.docx\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pptx\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsx\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsm\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.csv\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tsv\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PDFBrick.convert"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pdf\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.docx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.doc\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.rtf\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.odt\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pptx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ppt\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xlsm\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xls\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ods\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.odp\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.csv\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.tsv\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.html\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.htm\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xhtml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mhtml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mht\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.epub\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mobi\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.azw\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.azw3\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.prc\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.eml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mbox\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ipynb\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ics\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.vcf\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.srt\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.vtt\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.png\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpg\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.jpeg\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webp\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gif\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bmp\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.json\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.xml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.txt\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.log\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.yaml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.yml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.toml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ini\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cfg\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.conf\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.zip\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mp4\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.m4v\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mov\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.webm\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.svg\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.avif\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.psd\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cbz\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.vsdx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dxf\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.opml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ged\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gpx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.kml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.geojson\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.har\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pcap\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.pcapng\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.cap\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.parquet\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sqlite\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sqlite3\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.db3\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sav\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.dta\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bib\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ris\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ofx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.qfx\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.qif\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.camt\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.graphml\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.gexf\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.mmd\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sql\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.py\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.js\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ts\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.css\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.sh\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.ps1\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.bat\shell\PDFBrick.markdown"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.html\shell\PDFBrick.studio"
  DeleteRegKey HKCU "Software\Classes\SystemFileAssociations\.htm\shell\PDFBrick.studio"
!macroend

; The lists of files and folders PDFBrick keeps (the full path of every file opened, the folders added to search and
; to watch), the AI addresses allowed and the AI keys in Windows Credential Manager go with it even when "Delete app
; data" is not ticked: they say what is on the PC, or give access to an account. Kept on an update.
!macro NSIS_HOOK_POSTUNINSTALL
  ; the key older installers kept under their old publisher name ("github", before 0.8.1) goes too
  DeleteRegKey HKCU "Software\github\PDFBrick"
  DeleteRegKey /ifempty HKCU "Software\github"
  ${If} $UpdateMode <> 1
    SetShellVarContext current
    Delete "$APPDATA\${BUNDLEID}\granted-files.json"
    Delete "$APPDATA\${BUNDLEID}\search-folders.json"
    Delete "$APPDATA\${BUNDLEID}\watch-folders.json"
    Delete "$APPDATA\${BUNDLEID}\ai-addresses.json"
    ; one line for each provider in src-tauri/src/ai.rs (checked by the_uninstaller_removes_every_key)
    System::Call 'advapi32::CredDeleteW(w "openai.PDFBrick AI", i 1, i 0)'
    System::Call 'advapi32::CredDeleteW(w "anthropic.PDFBrick AI", i 1, i 0)'
    System::Call 'advapi32::CredDeleteW(w "gemini.PDFBrick AI", i 1, i 0)'
    System::Call 'advapi32::CredDeleteW(w "local.PDFBrick AI", i 1, i 0)'
    System::Call 'advapi32::CredDeleteW(w "custom.PDFBrick AI", i 1, i 0)'
    RmDir "$APPDATA\${BUNDLEID}"
    ; earlier versions of the files saved over (kept.rs): up to 2 GB of the person's own documents, which nothing
    ; could show or clear once PDFBrick is gone
    ; (a virus scanner or a closing PDFBrick can hold one of them for a moment: tried again for up to 5 seconds)
    StrCpy $R9 0
    ${Do}
      RMDir /r "$LOCALAPPDATA\${BUNDLEID}\kept"
      ${IfNot} ${FileExists} "$LOCALAPPDATA\${BUNDLEID}\kept\*.*"
        ${ExitDo}
      ${EndIf}
      IntOp $R9 $R9 + 1
      Sleep 500
    ${LoopUntil} $R9 >= 10
  ${EndIf}
!macroend
