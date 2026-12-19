; Makes dist\Instalar SlopPets.exe: the packaged app + the public pets of mascotas/. It installs, or updates the one already there.
; tools\installer-familia.iss makes the family one: the same + the pets of familia/ (not in git).
; First npm run package, then npm run installer.
#define App "..\dist\SlopPets-win32-x64"

[Setup]
AppId={{7D0B4C1E-52A9-4C43-9C0B-5B1F0A6E2F77}
AppName=SlopPets
; From package.json, given by npm run
AppVersion={#GetEnv("npm_package_version")}
AppPublisher=SlopPets
; Only for this user: no administrator needed
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
DefaultDirName={autopf}\SlopPets
DisableProgramGroupPage=yes
DisableDirPage=yes
; Updating with the app open: closed by PrepareToInstall. The way of Windows gives up if anything else is looking at a file.
CloseApplications=no
UninstallDisplayIcon={app}\SlopPets.exe
; No SetupIconFile: on this PC writing the icon into the .exe fails (EndUpdateResource 5). The app and its shortcuts do have it.
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
OutputDir=..\dist
#ifdef Familia
OutputBaseFilename=Instalar SlopPets (familia)
#else
OutputBaseFilename=Instalar SlopPets
#endif

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; What older versions had and this one does not
Type: filesandordirs; Name: "{app}\resources\app\pets\chispa"
Type: filesandordirs; Name: "{app}\resources\app\pets\tanque-t-34"

[Files]
; The app uses nothing from node_modules
Source: "{#App}\*"; DestDir: "{app}"; Excludes: "\resources\app\node_modules"; Flags: ignoreversion recursesubdirs
; A pet whose folder is already there is left alone, whole: one more picture in it would replace its drawing. They stay after uninstalling. Prompts and old pictures stay home.
Source: "..\mascotas\*"; DestDir: "{%USERPROFILE}\.claude-pets\pets"; Excludes: "*.bak,*.zip,PROMPT.txt,\index.json"; Check: NewPet; Flags: onlyifdoesntexist uninsneveruninstall recursesubdirs
#ifdef Familia
Source: "..\familia\*"; DestDir: "{%USERPROFILE}\.claude-pets\pets"; Excludes: "*.bak,*.zip,PROMPT.txt"; Check: NewPet; Flags: onlyifdoesntexist uninsneveruninstall recursesubdirs
#endif

[Icons]
Name: "{autoprograms}\SlopPets"; Filename: "{app}\SlopPets.exe"
Name: "{autodesktop}\SlopPets"; Filename: "{app}\SlopPets.exe"; Tasks: desktopicon

[Run]
; Also when silent: "Actualizar SlopPets" runs this with /SILENT and the app has to come back by itself
Filename: "{app}\SlopPets.exe"; Description: "{cm:LaunchProgram,SlopPets}"; Flags: nowait postinstall

[Code]
var
  Had: TStringList;

// The pets that were there before copying anything
procedure CurStepChanged(Step: TSetupStep);
var
  Found: TFindRec;
begin
  if Step <> ssInstall then Exit;
  Had := TStringList.Create;
  if FindFirst(ExpandConstant('{%USERPROFILE}\.claude-pets\pets\*'), Found) then
  try
    repeat
      if Found.Attributes and FILE_ATTRIBUTE_DIRECTORY <> 0 then Had.Add(Lowercase(Found.Name));
    until not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

function NewPet: Boolean;
begin
  Result := (Had = nil) or (Had.IndexOf(Lowercase(ExtractFileName(ExtractFileDir(ExpandConstant(CurrentFilename))))) < 0);
end;

const
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';
  RunName = 'electron.app.SlopPets';

// Windows doesn't let anyone write to a program that is running
function AppOpen: Boolean;
begin
  Result := FileExists(ExpandConstant('{app}\SlopPets.exe')) and not SaveStringToFile(ExpandConstant('{app}\SlopPets.exe'), '', True);
end;

// Only the one of this folder. Nothing is lost: it saves every change at once.
procedure CloseApp;
var
  Found, One: Variant;
  I: Integer;
begin
  try
    Found := CreateOleObject('WbemScripting.SWbemLocator');
    Found := Found.ConnectServer('.', 'root\cimv2');
    Found := Found.ExecQuery('SELECT * FROM Win32_Process WHERE Name = ''SlopPets.exe''');
    for I := 0 to Found.Count - 1 do
    try
      One := Found.ItemIndex(I);
      if not VarIsNull(One.ExecutablePath) and (CompareText(One.ExecutablePath, ExpandConstant('{app}\SlopPets.exe')) = 0) then One.Terminate;
    except
      // it went away with the others
    end;
  except
    Log('WMI: ' + GetExceptionMessage);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Tries: Integer;
begin
  Result := '';
  for Tries := 1 to 25 do
  begin
    if not AppOpen then Exit;
    if Tries mod 5 = 1 then CloseApp;
    Sleep(200);
  end;
  Result := 'SlopPets está abierta y no pude cerrarla. Ciérrala (clic derecho en la mascota → Salir) y reintenta.';
end;

function InitializeUninstall: Boolean;
begin
  Result := True;
  while Result and AppOpen do
    Result := SuppressibleMsgBox('SlopPets está abierta. Ciérrala (clic derecho en la mascota → Salir) y reintenta.', mbError, MB_RETRYCANCEL, IDCANCEL) = IDRETRY;
end;

// The app adds itself to the Windows startup; leave nothing pointing at a deleted program
procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Command: String;
begin
  if (Step = usPostUninstall) and RegQueryStringValue(HKCU, RunKey, RunName, Command) and (Pos(Lowercase(ExpandConstant('{app}\')), Lowercase(Command)) > 0) then
    RegDeleteValue(HKCU, RunKey, RunName);
end;
