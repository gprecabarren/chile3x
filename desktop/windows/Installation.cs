using Microsoft.Win32;
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

namespace Chile3X.WindowsNotices
{
    internal static class Installation
    {
        private const string Title = "Chile3X Avisos";

        public static int Run(bool uninstall)
        {
            Application.EnableVisualStyles();
            var home = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            var folder = Path.Combine(home, "Chile3X", "Avisos");
            var executable = Path.Combine(folder, "Chile3X.Avisos.exe");
            var shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Chile3X Avisos.lnk");
            var dataFolder = Path.Combine(home, "Chile3X.Avisos");
            var state = Path.Combine(dataFolder, "connection.dat");
            try
            {
                using (var mutex = new Mutex(false, @"Local\Chile3X.Avisos"))
                {
                    bool acquired;
                    try { acquired = mutex.WaitOne(0); }
                    catch (AbandonedMutexException) { acquired = true; }
                    if (!acquired)
                    {
                        MessageBox.Show("Sal de Chile3X Avisos desde el icono de la bandeja de Windows y vuelve a intentarlo.", Title,
                            MessageBoxButtons.OK, MessageBoxIcon.Information);
                        return 1;
                    }
                    try
                    {
                        if (uninstall) return Uninstall(executable, shortcut, state);
                        Directory.CreateDirectory(folder);
                        if (!SameFile(Application.ExecutablePath, executable)) CopyApplication(folder, executable);
                        CreateShortcut(shortcut, executable, folder);
                    }
                    finally { mutex.ReleaseMutex(); }
                }
                Process.Start(new ProcessStartInfo(executable) { UseShellExecute = true });
                return 0;
            }
            catch (Exception)
            {
                MessageBox.Show(uninstall ? "No se pudo quitar Chile3X Avisos de este equipo."
                    : "No se pudo instalar Chile3X Avisos en tu cuenta de Windows.", Title, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }

        private static bool SameFile(string source, string target)
        {
            return string.Equals(Path.GetFullPath(source), Path.GetFullPath(target), StringComparison.OrdinalIgnoreCase);
        }

        private static void CopyApplication(string folder, string executable)
        {
            var temporary = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                File.Copy(Application.ExecutablePath, temporary);
                if (File.Exists(executable)) File.Replace(temporary, executable, null);
                else File.Move(temporary, executable);
            }
            finally { File.Delete(temporary); }
        }

        private static void CreateShortcut(string shortcut, string executable, string folder)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(shortcut));
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", throwOnError: true));
            dynamic link = shell.CreateShortcut(shortcut);
            link.TargetPath = executable;
            link.WorkingDirectory = folder;
            link.IconLocation = executable + ",0";
            link.Description = "Avisos de administración de Chile3X";
            link.Save();
        }

        private static int Uninstall(string executable, string shortcut, string state)
        {
            if (SameFile(Application.ExecutablePath, executable))
            {
                MessageBox.Show("Para desinstalar, abre Quitar Chile3X desde la carpeta del paquete descargado.", Title,
                    MessageBoxButtons.OK, MessageBoxIcon.Information);
                return 1;
            }
            if (MessageBox.Show("¿Quieres quitar Chile3X Avisos y eliminar la vinculación de este equipo?", Title,
                MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 0;
            if (!EndConnection(state) && MessageBox.Show("No se confirmó la desvinculación. Puedes revocar el equipo desde el panel web. ¿Quieres quitar de todas formas la aplicación?", Title,
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return 1;
            using (var key = Registry.CurrentUser.OpenSubKey(NoticesForm.StartupKey, writable: true))
            {
                if (key != null) key.DeleteValue(NoticesForm.StartupName, false);
            }
            File.Delete(executable);
            File.Delete(shortcut);
            File.Delete(state);
            MessageBox.Show("Chile3X Avisos se quitó de tu cuenta de Windows.", Title, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 0;
        }

        private static bool EndConnection(string state)
        {
            try
            {
                var connection = WindowsNoticeClient.Load(state);
                if (connection.Token == null) return true;
                using (var client = new WindowsNoticeClient(WindowsNoticeClient.Production))
                {
                    client.Request(connection.Token, new { action = "disconnect" }).GetAwaiter().GetResult();
                }
                return true;
            }
            catch (ApiFailure error) { return error.Status == HttpStatusCode.Unauthorized; }
            catch (Exception) { return false; }
        }
    }
}
