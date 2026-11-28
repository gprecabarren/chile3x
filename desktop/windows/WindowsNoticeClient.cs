using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Chile3X.WindowsNotices
{
    internal sealed class Notice
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public string Body { get; set; }
        public string Path { get; set; }
        public override string ToString() { return Body; }
    }

    internal sealed class ApiReply
    {
        public bool Paired { get; set; }
        public string Error { get; set; }
        public int IntervalSeconds { get; set; }
        public Notice Notification { get; set; }
        public Notice[] Notifications { get; set; }
    }

    internal sealed class ApiFailure : Exception
    {
        public HttpStatusCode Status { get; private set; }
        public ApiFailure(HttpStatusCode status, string message) : base(message) { Status = status; }
    }

    internal sealed class ConnectionState
    {
        public string Token { get; set; }
        public string PendingCode { get; set; }
        public bool Paired { get; set; }
        public List<string> Acknowledged { get; set; }

        public ConnectionState()
        {
            Acknowledged = new List<string>();
        }
    }

    internal sealed class WindowsNoticeClient : IDisposable
    {
        public const string SettingsPath = "/admin/avisos-windows";
        public static readonly Uri Production = new Uri("https://chile3x.cl/");
        private static readonly Regex ValidCode = new Regex(@"\AW1-[A-Za-z0-9_-]{22}\z");
        private static readonly Regex ValidToken = new Regex(@"\Aw_[A-Za-z0-9_-]{43}\z");
        private static readonly Regex ValidId = new Regex(@"\A[a-f0-9]{32}\z");
        private static readonly byte[] StorageContext = Encoding.UTF8.GetBytes("Chile3X.WindowsNotices:v1");
        private readonly Uri origin;
        private readonly HttpClient http;
        private readonly JavaScriptSerializer json = new JavaScriptSerializer();

        public WindowsNoticeClient(Uri origin)
            : this(origin, new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        {
        }

#if LOCAL_QA
        internal WindowsNoticeClient(Uri origin, HttpMessageHandler handler)
#else
        private WindowsNoticeClient(Uri origin, HttpMessageHandler handler)
#endif
        {
            this.origin = origin;
            http = new HttpClient(handler)
            {
                Timeout = TimeSpan.FromSeconds(15),
                MaxResponseContentBufferSize = 64 * 1024,
            };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("Chile3X-Windows/1.0");
            http.DefaultRequestHeaders.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
        }

        public static bool IsCode(string value) { return value != null && ValidCode.IsMatch(value); }
        public static bool IsToken(string value) { return value != null && ValidToken.IsMatch(value); }
        public static bool IsNoticeId(string value) { return value != null && ValidId.IsMatch(value); }

        public static string NewToken()
        {
            byte[] bytes = new byte[32];
            using (var generator = RandomNumberGenerator.Create()) generator.GetBytes(bytes);
            return "w_" + Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        }

        public Uri Destination(string path)
        {
            Uri target;
            if (string.IsNullOrEmpty(path) || path.Length > 1024 || path[0] != '/'
                || path.StartsWith("//", StringComparison.Ordinal) || path.IndexOf('\\') >= 0
                || Regex.IsMatch(path, @"[\u0000-\u0020\u007F]") || !Uri.TryCreate(origin, path, out target)
                || !string.Equals(target.GetLeftPart(UriPartial.Authority), origin.GetLeftPart(UriPartial.Authority), StringComparison.Ordinal)
                || target.Fragment.Length > 0)
            {
                return null;
            }
            if (target.AbsolutePath == SettingsPath && target.Query.Length == 0 && path == SettingsPath) return target;
            return target.AbsolutePath == "/admin/avisos-moviles/abrir"
                && path.StartsWith("/admin/avisos-moviles/abrir?tipo=", StringComparison.Ordinal) ? target : null;
        }

        public async Task<ApiReply> Request(string token, object body)
        {
            using (var request = new HttpRequestMessage(HttpMethod.Post, new Uri(origin, "/api/avisos-windows")))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                request.Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json");
                using (var response = await http.SendAsync(request).ConfigureAwait(false))
                {
                    string text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                    ApiReply result = null;
                    if (response.Content.Headers.ContentType != null && response.Content.Headers.ContentType.MediaType == "application/json")
                    {
                        try { result = json.Deserialize<ApiReply>(text); }
                        catch (ArgumentException) { }
                        catch (InvalidOperationException) { }
                    }
                    if (!response.IsSuccessStatusCode || result == null)
                    {
                        string error = result == null ? null : result.Error;
                        throw new ApiFailure(response.StatusCode, string.IsNullOrWhiteSpace(error) || error.Length > 280
                            ? "Chile3X no pudo completar la solicitud. Intenta nuevamente." : error);
                    }
                    return result;
                }
            }
        }

        public static ConnectionState Load(string file)
        {
            if (!File.Exists(file)) return new ConnectionState();
            byte[] clear = ProtectedData.Unprotect(File.ReadAllBytes(file), StorageContext, DataProtectionScope.CurrentUser);
            var state = new JavaScriptSerializer().Deserialize<ConnectionState>(Encoding.UTF8.GetString(clear));
            if (state == null || (state.Token != null && !IsToken(state.Token)) || (state.Paired && state.Token == null)
                || (state.PendingCode != null && !IsCode(state.PendingCode)) || state.Acknowledged == null)
            {
                throw new InvalidDataException();
            }
            state.Acknowledged.RemoveAll(id => !IsNoticeId(id));
            state.Acknowledged = state.Acknowledged.GetRange(0, Math.Min(state.Acknowledged.Count, 20));
            return state;
        }

        public static void Save(string file, ConnectionState state)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(file));
            byte[] clear = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(state));
            byte[] ciphertext = ProtectedData.Protect(clear, StorageContext, DataProtectionScope.CurrentUser);
            string temporary = Path.Combine(Path.GetDirectoryName(file), Guid.NewGuid().ToString("N") + ".tmp");
            try
            {
                using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    output.Write(ciphertext, 0, ciphertext.Length);
                    output.Flush(true);
                }
                if (File.Exists(file)) File.Replace(temporary, file, null);
                else File.Move(temporary, file);
            }
            finally
            {
                if (File.Exists(temporary)) File.Delete(temporary);
            }
        }

        public void Dispose() { http.Dispose(); }
    }
}
