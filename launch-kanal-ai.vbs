Option Explicit

Dim shell, filesystem, root, launcher, exitCode, errorLog, message
Set shell = CreateObject("WScript.Shell")
Set filesystem = CreateObject("Scripting.FileSystemObject")

root = filesystem.GetParentFolderName(WScript.ScriptFullName)
launcher = filesystem.BuildPath(root, "launch-kanal-ai.cmd")

' Run the system launcher without leaving a console window on screen.
shell.Environment("PROCESS")("KANAL_AI_SILENT") = "1"
exitCode = shell.Run(Chr(34) & launcher & Chr(34), 0, True)

If exitCode <> 0 Then
    errorLog = filesystem.BuildPath(root, "launcher.error.log")
    message = "KANAL AI could not start."
    If filesystem.FileExists(errorLog) Then
        message = message & vbCrLf & vbCrLf & "Details: " & errorLog
    End If
    MsgBox message, 16, "KANAL AI"
End If
