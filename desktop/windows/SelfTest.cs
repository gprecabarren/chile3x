using System;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Chile3X.WindowsNotices
{
    internal static class SelfTest
    {
        private const string NoticeId = "0123456789abcdef0123456789abcdef";
        private const string Code = "W1-abcdefghijklmnopqrstuv";
        private const string Target = "/admin/avisos-moviles/abrir?tipo=registration&id=usr_local";

        private sealed class FakeServer : HttpMessageHandler
        {
            private readonly JavaScriptSerializer json = new JavaScriptSerializer();
            public string Token { get; set; }
            public bool Paired { get; private set; }
            public bool Acknowledged { get; private set; }

            protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Check(request.RequestUri.AbsoluteUri == "https://chile3x.cl/api/avisos-windows", "service URL");
                Check(request.Method == HttpMethod.Post, "HTTP verb");
                Check(request.Headers.Authorization.Scheme == "Bearer" && request.Headers.Authorization.Parameter == Token, "bearer");
                Check(!request.Headers.Contains("Cookie"), "no browser cookies");
                var input = json.DeserializeObject(await request.Content.ReadAsStringAsync()) as System.Collections.Generic.Dictionary<string, object>;
                string action = input["action"] as string;
                var notice = new { id = NoticeId, body = "Se registró una cuenta.", title = "Chile3X", path = Target };
                if (action == "pair")
                {
                    Check(Convert.ToString(input["code"]) == Code, "exact code");
                    Paired = true;
                    return Reply(HttpStatusCode.OK, new { paired = true });
                }
                if (!Paired) return Reply(HttpStatusCode.Unauthorized, new { error = "Equipo desvinculado." });
                if (action == "test") return Reply(HttpStatusCode.OK, new { notification = notice });
                if (action == "poll")
                {
                    Acknowledged = ((object[])input["acknowledged"]).Contains(NoticeId);
                    return Reply(HttpStatusCode.OK, new { notifications = Acknowledged ? new object[0] : new object[] { notice }, intervalSeconds = 60 });
                }
                Check(action == "disconnect", "disconnect action");
                Paired = false;
                return Reply(HttpStatusCode.OK, new { disconnected = true });
            }

            private HttpResponseMessage Reply(HttpStatusCode status, object body)
            {
                return new HttpResponseMessage(status) { Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json") };
            }
        }

        private static void Check(bool condition, string operation)
        {
            if (!condition) throw new InvalidOperationException("Falló la prueba: " + operation);
        }

        public static int RunWorker(Uri origin)
        {
            string code = Console.ReadLine();
            if (!WindowsNoticeClient.IsCode(code)) return 2;
            string token = WindowsNoticeClient.NewToken();
            try
            {
                using (var client = new WindowsNoticeClient(origin))
                {
                    bool paired = false;
                    try
                    {
                        var pair = client.Request(token, new { action = "pair", code }).GetAwaiter().GetResult();
                        paired = pair.Paired;
                        Check(paired, "local Worker pairing");
                        Check(client.Request(token, new { action = "pair", code }).GetAwaiter().GetResult().Paired, "idempotent local pairing");
                        var poll = client.Request(token, new { action = "poll", acknowledged = new string[0] }).GetAwaiter().GetResult();
                        Check(poll.Notifications != null && poll.IntervalSeconds == 60, "local Worker inbox");
                        foreach (var notice in poll.Notifications)
                            Check(WindowsNoticeClient.IsNoticeId(notice.Id) && client.Destination(notice.Path) != null, "local Worker notice destination");
                        var test = client.Request(token, new { action = "test" }).GetAwaiter().GetResult().Notification;
                        Check(test != null && WindowsNoticeClient.IsNoticeId(test.Id) && client.Destination(test.Path) != null, "local Worker test notice");
                    }
                    finally
                    {
                        if (paired) client.Request(token, new { action = "disconnect" }).GetAwaiter().GetResult();
                    }
                    try
                    {
                        client.Request(token, new { action = "poll", acknowledged = new string[0] }).GetAwaiter().GetResult();
                        throw new InvalidOperationException("La revocación no fue reconocida por el cliente.");
                    }
                    catch (ApiFailure error)
                    {
                        Check(error.Status == HttpStatusCode.Unauthorized, "local Worker revoked token");
                    }
                }
                Console.WriteLine("PASS native HTTP client against local Worker: pair, repeat pair, poll, test, disconnect and revoked token");
                return 0;
            }
            catch (ApiFailure error)
            {
                Console.Error.WriteLine("Respuesta inesperada del Worker local: HTTP " + (int)error.Status + ". " + error.Message);
                return 1;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }

        public static int Run()
        {
            string directory = Path.Combine(Path.GetTempPath(), "Chile3X.Notices.SelfTest." + Guid.NewGuid().ToString("N"));
            string file = Path.Combine(directory, "connection.dat");
            try
            {
                string token = WindowsNoticeClient.NewToken();
                Check(WindowsNoticeClient.IsToken(token) && token != WindowsNoticeClient.NewToken(), "random token");
                Check(WindowsNoticeClient.IsCode(Code) && !WindowsNoticeClient.IsCode(Code + "\n"), "strict pair code");
                var state = new ConnectionState { Token = token, PendingCode = Code };
                WindowsNoticeClient.Save(file, state);
                Check(!Encoding.UTF8.GetString(File.ReadAllBytes(file)).Contains(token), "DPAPI encryption");
                var restored = WindowsNoticeClient.Load(file);
                Check(!restored.Paired && restored.Token == token && restored.PendingCode == Code, "durable pairing retry");
                state.PendingCode = null;
                state.Paired = true;
                state.Acknowledged.Add(NoticeId);
                WindowsNoticeClient.Save(file, state);
                restored = WindowsNoticeClient.Load(file);
                Check(restored.Paired && restored.Acknowledged.Single() == NoticeId, "atomic state replacement");
                using (var fake = new FakeServer { Token = token })
                using (var client = new WindowsNoticeClient(WindowsNoticeClient.Production, fake))
                {
                    Check(client.Destination(Target).AbsoluteUri == "https://chile3x.cl" + Target, "verified target");
                    Check(client.Destination(WindowsNoticeClient.SettingsPath) != null, "settings link");
                    foreach (string invalid in new[] { "//foo.invalid", @"\foo.invalid", "/admin", "/admin/avisos-moviles/abrir?tipo=test#x",
                        "/admin/avisos-moviles/abrir?tipo=test\n", "/admin/a/../avisos-moviles/abrir?tipo=test", "javascript:alert(1)" })
                        Check(client.Destination(invalid) == null, "reject invalid target");

                    Check(client.Request(token, new { action = "pair", code = Code }).GetAwaiter().GetResult().Paired, "pairing reply");
                    Check(client.Request(token, new { action = "pair", code = Code }).GetAwaiter().GetResult().Paired, "repeat pairing");
                    var received = client.Request(token, new { action = "poll", acknowledged = new string[0] }).GetAwaiter().GetResult();
                    Check(received.IntervalSeconds == 60 && received.Notifications.Single().Id == NoticeId, "polling reply");
                    var test = client.Request(token, new { action = "test" }).GetAwaiter().GetResult();
                    Check(test.Notification.Body == "Se registró una cuenta.", "test reply");
                    Check(client.Request(token, new { action = "poll", acknowledged = state.Acknowledged }).GetAwaiter().GetResult().Notifications.Length == 0
                        && fake.Acknowledged, "acknowledged revision");
                    client.Request(token, new { action = "disconnect" }).GetAwaiter().GetResult();
                    try
                    {
                        client.Request(token, new { action = "poll", acknowledged = new string[0] }).GetAwaiter().GetResult();
                        throw new InvalidOperationException("La revocación no fue reconocida por el cliente.");
                    }
                    catch (ApiFailure error)
                    {
                        Check(error.Status == HttpStatusCode.Unauthorized && error.Message == "Equipo desvinculado.", "revocation reply");
                    }
                }
                Console.WriteLine("PASS DPAPI, retry, URL policy, pairing, polling, acknowledgement, test, disconnect and revocation");
                return 0;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
            finally
            {
                if (File.Exists(file)) File.Delete(file);
                if (Directory.Exists(directory)) Directory.Delete(directory);
            }
        }
    }
}
