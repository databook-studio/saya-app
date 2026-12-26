; SAYA's own answer to "delete the app's data" in the uninstaller.
;
; The installer's template would remove the whole data folder, chat worktrees and the files of
; chats without a folder included, and both can hold work that is saved nowhere else. So the template's step is switched off and
; the app's own files are removed here, each by name. Nothing is ever removed "with everything
; in it" from a folder that holds either. scripts/uninstall.test.mjs keeps the names in step
; with the app.

Var SayaDeleteData

!macro NSIS_HOOK_PREUNINSTALL
  StrCpy $SayaDeleteData 0
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    StrCpy $SayaDeleteData 1
  ${EndIf}
  ; The template's own removal reads this after the hook.
  StrCpy $DeleteAppDataCheckboxState 0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; "Open at login": the entry would point at a program that is gone. An update keeps it.
  ${If} $UpdateMode <> 1
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "SAYA"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "SAYA"
  ${EndIf}

  ${If} $SayaDeleteData = 1
    ; What the template would have cleared in the registry.
    DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty SHCTX "${MANUKEY}"
    DeleteRegValue HKCU "${MANUPRODUCTKEY}" "Installer Language"
    DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
    DeleteRegKey /ifempty HKCU "${MANUKEY}"

    SetShellVarContext current
    Delete "$APPDATA\${BUNDLEID}\app-state.json"
    Delete "$APPDATA\${BUNDLEID}\app-state.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\chat-meta.json"
    Delete "$APPDATA\${BUNDLEID}\chat-meta.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\drafts.json"
    Delete "$APPDATA\${BUNDLEID}\drafts.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\prompts.json"
    Delete "$APPDATA\${BUNDLEID}\prompts.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\git-trust.json"
    Delete "$APPDATA\${BUNDLEID}\git-trust.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\reach.json"
    Delete "$APPDATA\${BUNDLEID}\reach.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\reminders.json"
    Delete "$APPDATA\${BUNDLEID}\reminders.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\reminders.lock"
    Delete "$APPDATA\${BUNDLEID}\reminders.damaged.json"
    Delete "$APPDATA\${BUNDLEID}\reminders.damaged-2.json"
    Delete "$APPDATA\${BUNDLEID}\reminders.damaged-3.json"
    Delete "$APPDATA\${BUNDLEID}\settings.json"
    Delete "$APPDATA\${BUNDLEID}\settings.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\workspaces.json"
    Delete "$APPDATA\${BUNDLEID}\workspaces.json.tmp"
    Delete "$APPDATA\${BUNDLEID}\moved-from-dev.saya.app"
    RMDir /r "$APPDATA\${BUNDLEID}\preview-webview"

    ; Folders left empty by removed worktrees go; without /r, one with anything in it stays.
    FindFirst $0 $1 "$APPDATA\${BUNDLEID}\worktrees\*.*"
    saya_next_folder:
      StrCmp $1 "" saya_folders_done
      StrCmp $1 "." saya_skip_folder
      StrCmp $1 ".." saya_skip_folder
      RMDir "$APPDATA\${BUNDLEID}\worktrees\$1"
    saya_skip_folder:
      FindNext $0 $1
      Goto saya_next_folder
    saya_folders_done:
    FindClose $0
    RMDir "$APPDATA\${BUNDLEID}\worktrees"

    ${If} ${FileExists} "$APPDATA\${BUNDLEID}\worktrees\*.*"
      DetailPrint "Chat worktrees kept in $APPDATA\${BUNDLEID}\worktrees"
      MessageBox MB_OK|MB_ICONINFORMATION "Your chat worktrees were not deleted, because they can hold work that is saved nowhere else.$\r$\n$\r$\nYou will find them in:$\r$\n$APPDATA\${BUNDLEID}\worktrees" /SD IDOK
    ${Else}
      Delete "$APPDATA\${BUNDLEID}\worktrees.json"
      Delete "$APPDATA\${BUNDLEID}\worktrees.json.tmp"
    ${EndIf}
    ; Chats without a folder: the same, after the app's own mark in each, which is all an
    ; unused one may hold.
    FindFirst $0 $1 "$APPDATA\${BUNDLEID}\chats\*.*"
    saya_next_chat:
      StrCmp $1 "" saya_chats_done
      StrCmp $1 "." saya_skip_chat
      StrCmp $1 ".." saya_skip_chat
      Delete "$APPDATA\${BUNDLEID}\chats\$1\.git"
      Delete "$APPDATA\${BUNDLEID}\chats\$1\.saya-files-gone"
      RMDir "$APPDATA\${BUNDLEID}\chats\$1"
    saya_skip_chat:
      FindNext $0 $1
      Goto saya_next_chat
    saya_chats_done:
    FindClose $0
    RMDir "$APPDATA\${BUNDLEID}\chats"

    ${If} ${FileExists} "$APPDATA\${BUNDLEID}\chats\*.*"
      DetailPrint "Chat files kept in $APPDATA\${BUNDLEID}\chats"
      MessageBox MB_OK|MB_ICONINFORMATION "The files of your chats without a folder were not deleted.$\r$\n$\r$\nYou will find them in:$\r$\n$APPDATA\${BUNDLEID}\chats" /SD IDOK
    ${Else}
      Delete "$APPDATA\${BUNDLEID}\chats.json"
      Delete "$APPDATA\${BUNDLEID}\chats.json.tmp"
    ${EndIf}
    ; Only if nothing is left in it.
    RMDir "$APPDATA\${BUNDLEID}"

    ; The web view's cache and storage; the app keeps no work here.
    RMDir /r "$LOCALAPPDATA\${BUNDLEID}"
  ${EndIf}
!macroend
