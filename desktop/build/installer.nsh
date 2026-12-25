; Paperwing installer additions (included by electron-builder's NSIS script)
;
; File Explorer thumbnails for PDFs: registers resources\thumbnails\
; PaperwingThumbnails.dll (see native/win-thumbnails) as the thumbnail
; provider of Paperwing's PDF file type, so Explorer shows the first page while
; Paperwing is the default PDF app. For the user or for everyone, like the
; install (SHELL_CONTEXT: HKCU, or HKLM for /allusers).
;
; Settings > Apps > Default apps: registers Paperwing as an app that opens
; PDFs, so it's in the list of apps there and can be found by its name. (The
; file type alone only offers it when .pdf is searched for.) Which app opens
; PDFs stays each user's own choice.
;
; Open with: also registers Paperwing.exe itself as a program that opens PDFs.
; "PDF Document" is a name other PDF apps use too: one of them can take that
; file type over, or delete it when it's uninstalled, and Paperwing was then
; gone from Open with. Default apps uses a file type of Paperwing's own.

!define PW_THUMB_CLSID "{4EB59494-E569-4EDF-B77F-06CEDDC45EE2}"
!define PW_THUMB_DLL "$INSTDIR\resources\thumbnails\PaperwingThumbnails.dll"
; Paperwing's PDF file type: the fileAssociations name in electron-builder.yml
!define PW_PDF_PROGID "PDF Document"
; Paperwing's own PDF file type and program entry, for Default apps and Open
; with (the same as in default-app.cjs)
!define PW_OWN_PROGID "Paperwing.Document"
!define PW_PROGRAM "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
; IThumbnailProvider handler key
!define PW_THUMB_HANDLER "{e357fccd-a995-4576-b01f-234630154e96}"

; What Paperwing can open, for Default apps
!define PW_CAPABILITIES "Software\Paperwing\Capabilities"

!macro pwNotifyAssocChanged
  ; SHCNE_ASSOCCHANGED, SHCNF_FLUSH: Explorer reloads file type handlers
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)'
!macroend

; Takes a registration away if it starts this copy of Paperwing (a portable
; copy may have registered itself: Preferences, Default PDF app)
!macro pwRemoveIfOurs ROOT KEY
  ReadRegStr $R9 ${ROOT} "${KEY}\shell\open\command" ""
  ${if} $R9 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
    DeleteRegKey ${ROOT} "${KEY}"
  ${endif}
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PW_OWN_PROGID}" "" "PDF Document"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PW_OWN_PROGID}\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${PW_OWN_PROGID}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHELL_CONTEXT "${PW_PROGRAM}" "FriendlyAppName" "Paperwing"
  WriteRegStr SHELL_CONTEXT "${PW_PROGRAM}\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHELL_CONTEXT "${PW_PROGRAM}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHELL_CONTEXT "${PW_PROGRAM}\SupportedTypes" ".pdf" ""
  WriteRegStr SHELL_CONTEXT "${PW_CAPABILITIES}" "ApplicationName" "Paperwing"
  WriteRegStr SHELL_CONTEXT "${PW_CAPABILITIES}" "ApplicationDescription" "Free, open-source PDF editor"
  WriteRegStr SHELL_CONTEXT "${PW_CAPABILITIES}" "ApplicationIcon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHELL_CONTEXT "${PW_CAPABILITIES}\FileAssociations" ".pdf" "${PW_OWN_PROGID}"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "Paperwing" "${PW_CAPABILITIES}"
  ${if} ${FileExists} "${PW_THUMB_DLL}"
    WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${PW_THUMB_CLSID}" "" "Paperwing PDF thumbnails"
    WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${PW_THUMB_CLSID}\InprocServer32" "" "${PW_THUMB_DLL}"
    WriteRegStr SHELL_CONTEXT "Software\Classes\CLSID\${PW_THUMB_CLSID}\InprocServer32" "ThreadingModel" "Apartment"
    WriteRegStr SHELL_CONTEXT "Software\Classes\${PW_PDF_PROGID}\ShellEx\${PW_THUMB_HANDLER}" "" "${PW_THUMB_CLSID}"
    WriteRegStr SHELL_CONTEXT "Software\Classes\${PW_OWN_PROGID}\ShellEx\${PW_THUMB_HANDLER}" "" "${PW_THUMB_CLSID}"
  ${endif}
  !insertmacro pwNotifyAssocChanged
!macroend

!macro customUnInstall
  !insertmacro pwRemoveIfOurs SHELL_CONTEXT "Software\Classes\${PW_OWN_PROGID}"
  !insertmacro pwRemoveIfOurs SHELL_CONTEXT "${PW_PROGRAM}"
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "Paperwing"
  DeleteRegKey SHELL_CONTEXT "${PW_CAPABILITIES}"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\Paperwing"
  ; Explorer stops using the provider...
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${PW_PDF_PROGID}\ShellEx\${PW_THUMB_HANDLER}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\CLSID\${PW_THUMB_CLSID}"
  !insertmacro pwNotifyAssocChanged
  ; ...but its thumbnail process may still have the DLLs loaded. A loaded DLL
  ; can't be deleted, which would make the uninstall (and every update, which
  ; uninstalls the old version first) fail, but it can be moved: move them to
  ; the temp folder, where Windows cleans them up later.
  ${if} ${FileExists} "$INSTDIR\resources\thumbnails\*.*"
    GetTempFileName $R9
    Delete $R9
    CreateDirectory $R9
    Rename "$INSTDIR\resources\thumbnails\PaperwingThumbnails.dll" "$R9\PaperwingThumbnails.dll"
    Rename "$INSTDIR\resources\thumbnails\pdfium.dll" "$R9\pdfium.dll"
    ; Deleted now if nothing has them loaded
    Delete "$R9\PaperwingThumbnails.dll"
    Delete "$R9\pdfium.dll"
    RMDir $R9
  ${endif}
!macroend
