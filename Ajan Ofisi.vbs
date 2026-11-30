' Ajan Ofisi baslatici: sunucu kapaliysa gizlice baslatir, paneli uygulama penceresi olarak acar.
Option Explicit
Dim sh, fso, dir, url, i
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:4747"

If Not IsUp() Then
  sh.CurrentDirectory = dir
  sh.Run "cmd /c node server.js > sunucu.log 2>&1", 0, False
  For i = 1 To 60
    WScript.Sleep 250
    If IsUp() Then Exit For
  Next
  If Not IsUp() Then
    MsgBox "Ajan Ofisi baslatilamadi. Ayrintilar icin klasordeki sunucu.log dosyasina bak.", 48, "Ajan Ofisi"
    WScript.Quit 1
  End If
End If

' Edge uygulama modu: adres cubugu olmayan ayri pencere. Edge yoksa varsayilan tarayici.
On Error Resume Next
sh.Run "msedge --app=" & url & " --window-size=1440,900", 1, False
If Err.Number <> 0 Then
  Err.Clear
  sh.Run url, 1, False
End If

Function IsUp()
  Dim http
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 400, 400, 400, 400
  http.Open "GET", url & "/api/ping", False
  http.Send
  IsUp = (Err.Number = 0)
  If IsUp Then IsUp = (http.Status = 200)
End Function
