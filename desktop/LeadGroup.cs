// Lead Group desktop launcher (Windows): opens the Lead Group site in its own app window
// (Microsoft Edge app mode). Fingerprint, Face ID and Windows Hello sign-in work as in the browser.
// The server address is read from "server.txt" next to the exe (first line); default below.
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Lead Group")]
[assembly: System.Reflection.AssemblyProduct("Lead Group")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

static class LeadGroup
{
    const string DefaultServer = "http://192.168.1.54:3000";

    [STAThread]
    static void Main()
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string server = DefaultServer;
        string cfg = Path.Combine(dir, "server.txt");
        if (File.Exists(cfg))
        {
            string line = File.ReadAllLines(cfg).Length > 0 ? File.ReadAllLines(cfg)[0].Trim() : "";
            if (line.StartsWith("http://") || line.StartsWith("https://")) server = line;
        }

        string edge = FindEdge();
        if (edge == null)
        {
            MessageBox.Show("Microsoft Edge is required to open Lead Group.\n\nOpen " + server + " in your browser instead.", "Lead Group", MessageBoxButtons.OK, MessageBoxIcon.Information);
            Process.Start(server);
            return;
        }
        // A separate profile folder keeps the Lead Group window (and its sign-in) apart from normal browsing.
        string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LeadGroup", "EdgeProfile");
        Directory.CreateDirectory(profile);
        var psi = new ProcessStartInfo(edge, "--app=\"" + server + "\" --user-data-dir=\"" + profile + "\" --no-first-run --window-size=1280,860");
        psi.UseShellExecute = false;
        Process.Start(psi);
    }

    static string FindEdge()
    {
        string[] roots = {
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
        };
        foreach (string r in roots)
        {
            string p = Path.Combine(r, "Microsoft", "Edge", "Application", "msedge.exe");
            if (File.Exists(p)) return p;
        }
        return null;
    }
}
