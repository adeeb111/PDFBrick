// A small C# 5 app with a door, for the test (csharp/test.sh): "Demo.exe abilities.json" opens it; "Demo.exe --mcp" is the helper.
using System;
using System.IO;
using AppDoorSdk;
static class Demo
{
    static int Main(string[] args)
    {
        if (args.Length > 0 && args[0] == "--mcp") return Door.Helper("csdemo", "C# Demo");
        string m = File.ReadAllText(args[0]).Replace("\"app_id\": \"adeebometer\"", "\"app_id\": \"csdemo\"");
        bool refused = false; try { Door.Open("{}", null, delegate { return ""; }, delegate { return Said.No; }); } catch (InvalidOperationException) { refused = true; }
        using (var d = Door.Open(m, null, delegate(string tool, string a) { if (tool == "flush_dns") throw new Exception("not today \u00e9"); return "{\"tool\":\"" + tool + "\",\"got\":" + a + ",\"name\":\"\u00e9t\u00e9\"}"; }, delegate(string q) { Console.Error.WriteLine("asked " + q); return Said.Yes; }))
        {
            d.Set("{\"on\":true,\"max_level\":\"P3\",\"personal\":true,\"groups\":{\"*\":true},\"tools\":{\"*\":\"featured\"}}");
            bool bad = false; try { d.Set("{\"on\":3}"); } catch (ArgumentException) { bad = true; }
            Console.WriteLine("open " + refused + " " + bad + " " + d.Settings.Contains("\"on\":true"));
            Console.ReadLine();
            Console.WriteLine(d.History);
        }
        return 0;
    }
}
