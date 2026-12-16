using System;
using System.IO;
using System.IO.Compression;
using System.Windows.Forms;
using System.Diagnostics;
using System.Reflection;
class Setup {
 [STAThread] static int Main(string[] args) {
  bool test = args.Length == 1 && args[0]=="--smoke";
  try {
   var dir = test ? Path.GetFullPath("test-install") : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","SoulDesk");
   if (!test && MessageBox.Show("Install or update SoulDesk? Close any running copy first.\n"+dir, "SoulDesk · 栖灵",MessageBoxButtons.OKCancel)!=DialogResult.OK) return 0;
   Directory.CreateDirectory(dir);
   using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("portable"))
   using(var zip=new ZipArchive(data,ZipArchiveMode.Read)) {
    foreach(var file in zip.Entries) {
     var path=Path.GetFullPath(Path.Combine(dir,file.FullName));
     if(!path.StartsWith(dir+Path.DirectorySeparatorChar)) throw new InvalidDataException();
     Directory.CreateDirectory(Path.GetDirectoryName(path));
     if(file.Name.Length>0) file.ExtractToFile(path,true);
    }
   }
   string exe=Path.Combine(dir,"SoulDesk.exe");
   if(test){var p=Process.Start(exe,"--smoke");p.WaitForExit();return p.ExitCode;}
   dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
   dynamic shortcut=shell.CreateShortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"SoulDesk.lnk"));
   shortcut.TargetPath=exe;shortcut.WorkingDirectory=dir;shortcut.Save();
   Process.Start(exe);return 0;
  } catch(Exception e){if(!test)MessageBox.Show(e.Message,"SoulDesk");else File.WriteAllText("failure.txt",e.ToString());return 1;}
 }
}
