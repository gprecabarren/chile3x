using Microsoft.Win32;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Chile3X.WindowsNotices
{
    internal static class Program
    {
        [STAThread]
        private static int Main(string[] args)
        {
            var origin = WindowsNoticeClient.Production;
            var folder = "Chile3X.Avisos";
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
#if LOCAL_QA
            if (args.Length == 1 && args[0] == "--self-test") return SelfTest.Run();
            if (args.Length == 2 && (args[0] == "--qa-origin" || args[0] == "--self-test-worker"))
            {
                if (!Uri.TryCreate(args[1], UriKind.Absolute, out origin) || !origin.IsLoopback
                    || (origin.Scheme != "http" && origin.Scheme != "https") || origin.AbsolutePath != "/"
                    || origin.UserInfo.Length != 0 || origin.Query.Length != 0 || origin.Fragment.Length != 0) return 2;
                if (args[0] == "--self-test-worker") return SelfTest.RunWorker(origin);
                folder += ".QA." + origin.Port;
            }
            else if (args.Length != 0)
            {
                return 2;
            }
#else
            if (args.Length == 1 && args[0] == "--install") return Installation.Run(uninstall: false);
            if (args.Length == 1 && args[0] == "--uninstall") return Installation.Run(uninstall: true);
            if (args.Length > 1 || (args.Length == 1 && args[0] != "--tray")) return 2;
#endif
            using (var mutex = new Mutex(false, @"Local\" + folder))
            using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\" + folder + ".Show"))
            {
                try
                {
                    if (!mutex.WaitOne(0))
                    {
                        if (args.Length != 1) show.Set();
                        return 0;
                    }
                }
                catch (AbandonedMutexException) { }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                string store = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), folder, "connection.dat");
                string executable = Application.ExecutablePath;
                using (var icon = Icon.ExtractAssociatedIcon(executable))
                using (var client = new WindowsNoticeClient(origin))
                using (var form = new NoticesForm(client, store, icon ?? SystemIcons.Information,
                    canStartWithWindows: origin.Equals(WindowsNoticeClient.Production), startInTray: args.Length == 1))
                {
                    form.CreateControl();
                    var waiter = ThreadPool.RegisterWaitForSingleObject(show, delegate
                    {
                        if (form.IsDisposed || !form.IsHandleCreated) return;
                        try { form.BeginInvoke(new Action(form.ShowWindow)); }
                        catch (InvalidOperationException) { }
                    }, null, Timeout.Infinite, false);
                    try { Application.Run(form); }
                    finally { waiter.Unregister(null); }
                }
                mutex.ReleaseMutex();
            }
            return 0;
        }
    }

    internal sealed class NoticesForm : Form
    {
        internal const string StartupKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        internal const string StartupName = "Chile3X.Avisos";
        private const int RecentLimit = 20;
        private readonly WindowsNoticeClient client;
        private readonly string stateFile;
        private readonly Label status = new Label { AutoSize = true, Dock = DockStyle.Top, Text = "Preparando avisos…" };
        private readonly TextBox pairingCode = new TextBox { MaxLength = 25, Width = 225, AccessibleName = "Código de vinculación" };
        private readonly Button pair = NewButton("Vincular");
        private readonly Button test = NewButton("Probar aviso");
        private readonly Button unlink = NewButton("Desvincular");
        private readonly Button refresh = NewButton("Actualizar");
        private readonly Button open = NewButton("Abrir aviso");
        private readonly CheckBox startup = new CheckBox { Text = "Iniciar automáticamente con Windows", AutoSize = true, Enabled = false };
        private readonly ListBox recent = new ListBox { Dock = DockStyle.Fill, AccessibleName = "Avisos recientes", HorizontalScrollbar = true, IntegralHeight = false };
        private readonly System.Windows.Forms.Timer pollTimer = new System.Windows.Forms.Timer { Interval = 60000 };
        private readonly System.Windows.Forms.Timer balloonTimer = new System.Windows.Forms.Timer { Interval = 12000 };
        private readonly NotifyIcon tray;
        private readonly ToolStripMenuItem trayTest = new ToolStripMenuItem("Probar aviso");
        private readonly Queue<KeyValuePair<Notice, bool>> balloons = new Queue<KeyValuePair<Notice, bool>>();
        private ConnectionState connection;
        private Notice activeNotice;
        private bool busy;
        private bool quitting;
        private bool disposed;
        private bool storageWarning;
        private bool changingStartup;
        private readonly bool startInTray;

        public NoticesForm(WindowsNoticeClient client, string stateFile, Icon icon, bool canStartWithWindows, bool startInTray)
        {
            this.client = client;
            this.stateFile = stateFile;
            this.startInTray = startInTray;
            Text = "Chile3X · Avisos de administración";
            Icon = icon;
            MinimumSize = new Size(440, 440);
            ClientSize = new Size(570, 450);
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.Dpi;
            Padding = new Padding(16);

            var settings = NewButton("Abrir ajustes y obtener código");
            settings.Click += delegate { OpenPath(WindowsNoticeClient.SettingsPath); };
            var connectionActions = Row(pairingCode, pair, settings);
            var noticeActions = Row(refresh, test, unlink);
            var top = new Label { Text = "Avisos de administración", AutoSize = true, Font = new Font(Font.FontFamily, Font.Size + 6, FontStyle.Bold), Margin = new Padding(3, 3, 3, 8) };
            var pairingLabel = new Label { Text = "Código de vinculación del panel", AutoSize = true, Margin = new Padding(3, 10, 3, 3) };
            var heading = new Label { Text = "Avisos recientes", AutoSize = true, Margin = new Padding(3, 12, 3, 3) };
            var content = new TableLayoutPanel { ColumnCount = 1, Dock = DockStyle.Fill };
            content.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            foreach (Control item in new Control[] { top, status, pairingLabel, connectionActions, noticeActions, startup, heading })
            {
                content.RowStyles.Add(new RowStyle(SizeType.AutoSize));
                content.Controls.Add(item);
            }
            content.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            content.Controls.Add(recent);
            content.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            content.Controls.Add(Row(open));
            Controls.Add(content);
            content.SizeChanged += delegate { status.MaximumSize = new Size(Math.Max(160, content.ClientSize.Width - 12), 0); };

            var trayMenu = new ContextMenuStrip();
            trayMenu.Items.Add("Mostrar ventana", null, delegate { ShowWindow(); });
            trayMenu.Items.Add("Abrir ajustes", null, delegate { OpenPath(WindowsNoticeClient.SettingsPath); });
            trayMenu.Items.Add(trayTest);
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add("Salir de Chile3X Avisos", null, delegate { Quit(); });
            tray = new NotifyIcon { Icon = icon, Text = "Chile3X · Avisos de administración", Visible = true, ContextMenuStrip = trayMenu };
            tray.DoubleClick += delegate { ShowWindow(); };
            tray.BalloonTipClicked += delegate { if (activeNotice != null) OpenPath(activeNotice.Path); };

            pairingCode.TextChanged += delegate { ApplyState(); };
            pairingCode.KeyDown += async delegate(object sender, KeyEventArgs args)
            {
                if (args.KeyCode != Keys.Enter || !pair.Enabled) return;
                args.SuppressKeyPress = true;
                await Pair();
            };
            pair.Click += async delegate { await Pair(); };
            refresh.Click += async delegate { await Poll(true); };
            test.Click += async delegate { await Test(); };
            trayTest.Click += async delegate { await Test(); };
            unlink.Click += async delegate { await Disconnect(); };
            recent.SelectedIndexChanged += delegate { open.Enabled = recent.SelectedItem is Notice; };
            recent.DoubleClick += delegate { OpenSelection(); };
            open.Click += delegate { OpenSelection(); };
            startup.Visible = canStartWithWindows;
            if (canStartWithWindows) ReadStartup();
            startup.CheckedChanged += delegate { SaveStartup(); };
            pollTimer.Tick += async delegate { await Poll(false); };
            balloonTimer.Tick += delegate { NextBalloon(); };

            try { connection = WindowsNoticeClient.Load(stateFile); }
            catch (Exception error)
            {
                if (!(error is IOException || error is UnauthorizedAccessException || error is CryptographicException
                    || error is ArgumentException || error is InvalidOperationException)) throw;
                connection = new ConnectionState();
                storageWarning = true;
            }
            pairingCode.Text = connection.PendingCode ?? "";
            status.Text = connection.Paired ? "Equipo vinculado. Buscando avisos…"
                : storageWarning ? "No pudimos leer la vinculación de este equipo. Puedes vincularlo otra vez."
                : "Vincula este equipo desde tu sesión de administración.";
            ApplyState();
            Shown += async delegate
            {
                if (this.startInTray) Hide();
                if (connection.Paired) await Poll(false);
            };
            FormClosing += delegate(object sender, FormClosingEventArgs args)
            {
                if (quitting || (args.CloseReason != CloseReason.UserClosing && args.CloseReason != CloseReason.None)) return;
                args.Cancel = true;
                Hide();
            };
        }

        private static Button NewButton(string text)
        {
            return new Button { Text = text, AutoSize = true, Padding = new Padding(2) };
        }

        private static FlowLayoutPanel Row(params Control[] children)
        {
            var row = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, WrapContents = true };
            row.Controls.AddRange(children);
            return row;
        }

        private void ApplyState()
        {
            if (connection == null) return;
            pairingCode.Enabled = !busy && !connection.Paired;
            pair.Enabled = pairingCode.Enabled && WindowsNoticeClient.IsCode(pairingCode.Text.Trim());
            unlink.Enabled = refresh.Enabled = test.Enabled = trayTest.Enabled = !busy && connection.Paired;
            open.Enabled = recent.SelectedItem is Notice;
            if (!connection.Paired) pollTimer.Stop();
        }

        private string FriendlyError(Exception error)
        {
            var api = error as ApiFailure;
            if (api != null) return api.Message;
            if (error is HttpRequestException || error is TaskCanceledException)
                return "No se pudo conectar con Chile3X. Comprueba internet y vuelve a intentar.";
            if (error is CryptographicException || error is IOException || error is UnauthorizedAccessException)
                return "No se pudo guardar la vinculación protegida de este equipo.";
            return "No se pudo completar la operación. Vuelve a intentarlo.";
        }

        private async Task Pair()
        {
            if (busy || connection.Paired) return;
            string code = pairingCode.Text.Trim();
            if (!WindowsNoticeClient.IsCode(code)) return;
            busy = true;
            ApplyState();
            bool success = false;
            try
            {
                connection.Token = connection.Token ?? WindowsNoticeClient.NewToken();
                connection.PendingCode = code;
                Save();
                var reply = await client.Request(connection.Token, new { action = "pair", code });
                if (!reply.Paired) throw new InvalidDataException();
                connection.Paired = true;
                connection.PendingCode = null;
                Save();
                pairingCode.Clear();
                success = true;
                status.Text = "Equipo vinculado. Puedes probar un aviso.";
            }
            catch (Exception error) { status.Text = FriendlyError(error); }
            finally
            {
                busy = false;
                ApplyState();
                if (connection.Paired) pollTimer.Start();
            }
            if (success) await Poll(false);
        }

        private async Task Poll(bool manual)
        {
            if (busy || !connection.Paired) return;
            busy = true;
            ApplyState();
            try
            {
                var previous = connection.Acknowledged.ToArray();
                var reply = await client.Request(connection.Token, new { action = "poll", acknowledged = previous });
                if (reply.Notifications == null || reply.Notifications.Length > 10) throw new InvalidDataException();
                pollTimer.Interval = Math.Max(45, Math.Min(300, reply.IntervalSeconds == 0 ? 60 : reply.IntervalSeconds)) * 1000;
                connection.Acknowledged.RemoveAll(id => Array.IndexOf(previous, id) >= 0);
                foreach (Notice notice in reply.Notifications) Enqueue(notice, acknowledge: true);
                if (previous.Length > 0) Save();
                status.Text = "Última consulta a Chile3X: " + DateTime.Now.ToString("HH:mm") + ".";
                if (!balloonTimer.Enabled && balloons.Count > 0) NextBalloon();
            }
            catch (ApiFailure error)
            {
                if (error.Status == HttpStatusCode.Unauthorized) Forget("La vinculación venció o fue retirada. Genera otro código en el panel.");
                else status.Text = FriendlyError(error);
            }
            catch (Exception error)
            {
                status.Text = manual ? FriendlyError(error) : "No hay conexión con Chile3X. Volveremos a consultar.";
            }
            finally
            {
                busy = false;
                ApplyState();
                if (connection.Paired) pollTimer.Start();
            }
        }

        private async Task Test()
        {
            if (busy || !connection.Paired) return;
            busy = true;
            ApplyState();
            try
            {
                var reply = await client.Request(connection.Token, new { action = "test" });
                if (!Enqueue(reply.Notification, acknowledge: false)) throw new InvalidDataException();
                status.Text = "Aviso de prueba recibido. También aparece en Avisos recientes.";
                if (!balloonTimer.Enabled) NextBalloon();
            }
            catch (ApiFailure error)
            {
                if (error.Status == HttpStatusCode.Unauthorized) Forget("La vinculación venció o fue retirada. Genera otro código en el panel.");
                else status.Text = FriendlyError(error);
            }
            catch (Exception error) { status.Text = FriendlyError(error); }
            finally { busy = false; ApplyState(); }
        }

        private async Task Disconnect()
        {
            if (busy || !connection.Paired) return;
            busy = true;
            ApplyState();
            if (MessageBox.Show(this, "¿Quieres dejar de recibir avisos de Chile3X en este equipo?", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
            {
                busy = false;
                ApplyState();
                return;
            }
            try
            {
                await client.Request(connection.Token, new { action = "disconnect" });
                Forget("Equipo desvinculado.");
            }
            catch (ApiFailure error)
            {
                if (error.Status == HttpStatusCode.Unauthorized) Forget("Equipo desvinculado.");
                else status.Text = FriendlyError(error);
            }
            catch (Exception error) { status.Text = FriendlyError(error); }
            finally { busy = false; ApplyState(); }
        }

        private void Forget(string message)
        {
            connection = new ConnectionState();
            balloons.Clear();
            balloonTimer.Stop();
            activeNotice = null;
            recent.Items.Clear();
            pairingCode.Clear();
            status.Text = message;
            try { Save(); }
            catch (Exception error) { status.Text += " " + FriendlyError(error); }
        }

        private void Save()
        {
            WindowsNoticeClient.Save(stateFile, connection);
            storageWarning = false;
        }

        private bool Enqueue(Notice notice, bool acknowledge)
        {
            if (notice == null || !WindowsNoticeClient.IsNoticeId(notice.Id) || string.IsNullOrWhiteSpace(notice.Body)
                || notice.Body.Length > 300 || client.Destination(notice.Path) == null) return false;
            foreach (Notice old in recent.Items)
                if (old.Id == notice.Id) return false;
            foreach (var item in balloons)
                if (item.Key.Id == notice.Id) return false;
            if (connection.Acknowledged.Contains(notice.Id)) return false;
            recent.Items.Insert(0, notice);
            if (recent.Items.Count > RecentLimit) recent.Items.RemoveAt(RecentLimit);
            balloons.Enqueue(new KeyValuePair<Notice, bool>(notice, acknowledge));
            return true;
        }

        private void NextBalloon()
        {
            balloonTimer.Stop();
            if (balloons.Count == 0) return;
            var item = balloons.Dequeue();
            activeNotice = item.Key;
            tray.ShowBalloonTip(10000, "Chile3X", activeNotice.Body, ToolTipIcon.Info);
            if (item.Value && !connection.Acknowledged.Contains(activeNotice.Id))
            {
                connection.Acknowledged.Insert(0, activeNotice.Id);
                if (connection.Acknowledged.Count > 20) connection.Acknowledged.RemoveAt(20);
                try { Save(); }
                catch (Exception error) { status.Text = FriendlyError(error); }
            }
            balloonTimer.Start();
        }

        public void ShowWindow()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        private void OpenSelection()
        {
            var notice = recent.SelectedItem as Notice;
            if (notice != null) OpenPath(notice.Path);
        }

        private void OpenPath(string path)
        {
            Uri destination = client.Destination(path);
            if (destination == null) return;
            try { Process.Start(new ProcessStartInfo(destination.AbsoluteUri) { UseShellExecute = true }); }
            catch (System.ComponentModel.Win32Exception) { status.Text = "No se pudo abrir tu navegador predeterminado."; }
        }

        private string StartupCommand { get { return "\"" + Application.ExecutablePath + "\" --tray"; } }

        private void ReadStartup()
        {
            changingStartup = true;
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(StartupKey))
                    startup.Checked = key != null && string.Equals(key.GetValue(StartupName) as string, StartupCommand, StringComparison.OrdinalIgnoreCase);
                startup.Enabled = true;
            }
            catch (UnauthorizedAccessException) { }
            catch (System.Security.SecurityException) { }
            finally { changingStartup = false; }
        }

        private void SaveStartup()
        {
            if (changingStartup) return;
            try
            {
                using (var key = Registry.CurrentUser.CreateSubKey(StartupKey))
                {
                    if (startup.Checked) key.SetValue(StartupName, StartupCommand, RegistryValueKind.String);
                    else key.DeleteValue(StartupName, false);
                }
            }
            catch (Exception error)
            {
                if (!(error is UnauthorizedAccessException || error is System.Security.SecurityException || error is IOException)) throw;
                ReadStartup();
                status.Text = "Windows no permitió cambiar el inicio automático.";
            }
        }

        private void Quit()
        {
            quitting = true;
            Close();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing && !disposed)
            {
                disposed = true;
                pollTimer.Dispose();
                balloonTimer.Dispose();
                if (tray != null)
                {
                    tray.Visible = false;
                    if (tray.ContextMenuStrip != null) tray.ContextMenuStrip.Dispose();
                    tray.Dispose();
                }
            }
            base.Dispose(disposing);
        }
    }
}
