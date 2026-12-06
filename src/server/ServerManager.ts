import * as vscode from "vscode";
import { ChildProcess, execFileSync, spawn } from "child_process";
import * as http from "http";
import * as net from "net";
import { OpencodeViewProvider } from "../webview/OpencodeViewProvider";
import { startWebviewProxy } from "../proxy/WebviewProxy";

export class ServerManager {
  private serverProcess: ChildProcess | undefined;
  private proxyServer: http.Server | undefined;

  async start(
    provider: OpencodeViewProvider,
    context: vscode.ExtensionContext,
    port: number,
    proxyPort: number,
    exposeToNetwork: boolean = false,
    opencodePath: string = "",
  ): Promise<void> {
    const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

    if (!cwd) {
      provider.setError("No workspace folder open.", false);
      return;
    }

    // Persist the port so we can reuse it next time (preserves iframe localStorage)
    context.globalState.update("opencode.serverPort", port);
    context.globalState.update("opencode.proxyPort", proxyPort);

    const workspacePath = `/${Buffer.from(cwd).toString("base64url")}`;

    const setWebviewServerUrl = async (url: URL) => {
      url.pathname = workspacePath;
      const externalUri = await vscode.env.asExternalUri(
        vscode.Uri.parse(url.toString()),
      );
      provider.setServerUrl(externalUri.toString());
    };

    // Helper: start the keyboard proxy and hand the proxied URL to the provider.
    // If another VS Code window already owns the proxy on the stored port we
    // reuse it instead of spinning up a second proxy (which would land on a
    // different port → different origin → lost localStorage preferences).
    const serveViaProxy = async (serverUrl: string) => {
      try {
        const parsed = new URL(serverUrl);
        const realPort = parseInt(parsed.port, 10);

        // Check whether the proxy from another window is still alive.
        if (
          proxyPort > 0 &&
          (await this.isServerAlive(`http://localhost:${proxyPort}`))
        ) {
          // Proxy already running — just reuse it (no new server to track).
          await setWebviewServerUrl(
            new URL(`http://localhost:${proxyPort}`),
          );
          return;
        }

        const result = await startWebviewProxy(realPort, proxyPort);
        this.proxyServer = result.server;

        if (result.port !== proxyPort) {
          context.globalState.update("opencode.proxyPort", result.port);
        }

        await setWebviewServerUrl(new URL(`http://localhost:${result.port}`));
      } catch {
        // Fallback: serve without proxy
        try {
          const u = new URL(serverUrl);
          if (u.hostname === "0.0.0.0" || u.hostname === "::") {
            u.hostname = "localhost";
          }
          await setWebviewServerUrl(u);
        } catch {
          provider.setServerUrl(serverUrl);
        }
      }
    };

    // Check if a server from the previous session is still running on this port.
    // If so, just reuse it instead of spawning a new one.
    const existingUrl = `http://localhost:${port}`;
    if (await this.isServerAlive(existingUrl)) {
      await serveViaProxy(existingUrl);
      return;
    }

    const portAvailable = await this.isPortAvailable(port);
    if (!portAvailable) {
      provider.setError(
        `Port ${port} is already in use. Configure a free port or stop the process using port ${port}, then restart.`,
        false,
      );
      return;
    }

    try {
      const args = ["serve", "--port", port.toString()];
      if (exposeToNetwork) {
        args.push("--mdns");
      }
      const opencodeCommand = opencodePath.trim() || "opencode";
      const isWindows = process.platform === "win32";

      // On Windows the `opencode` shim is a .cmd file, which Node cannot
      // execute without a shell. Verify it exists first so we can show a
      // helpful message instead of a generic shell exit code.
      if (isWindows && !opencodePath.trim()) {
        try {
          execFileSync("where.exe", ["opencode"], { stdio: "ignore" });
        } catch {
          provider.setError("Could not find the <code>opencode</code> CLI.");
          return;
        }
      }

      const commandLine = [opencodeCommand, ...args]
        .map((part) => `"${part.replace(/"/g, '""')}"`)
        .join(" ");

      this.serverProcess = spawn(
        isWindows ? commandLine : opencodeCommand,
        isWindows ? [] : args,
        {
          cwd,
          stdio: "pipe",
          shell: isWindows,
          windowsHide: true,
          env: {
            ...process.env,
            OPENCODE_CALLER: "vscode",
          },
        },
      );

      let resolved = false;

      const onUrl = (url: string) => {
        if (resolved) return;
        resolved = true;
        serveViaProxy(url);
      };

      // Parse stdout/stderr for the server URL
      const handleOutput = (data: Buffer) => {
        const output = data.toString();
        const match = output.match(/https?:\/\/[^\s]+/);
        if (match) onUrl(match[0]);
      };

      this.serverProcess.stdout?.on("data", handleOutput);
      this.serverProcess.stderr?.on("data", handleOutput);

      this.serverProcess.on("error", (err) => {
        if (resolved) return;
        resolved = true;
        if ((err as NodeJS.ErrnoException).code === "ENOENT") {
          if (opencodePath.trim()) {
            provider.setError(
              "Could not find the configured <code>opencode.path</code> executable.",
            );
          } else {
            provider.setError("Could not find the <code>opencode</code> CLI.");
          }
        } else {
          provider.setError(`Failed to start server: ${err.message}`);
        }
      });

      this.serverProcess.on("exit", (code) => {
        if (code !== null && code !== 0) {
          if (!resolved) {
            resolved = true;
            provider.setError(
              `OpenCode server exited with code ${code}. Check that your opencode installation is working.`,
            );
          }
        }
      });

      // Fallback: if we don't see a URL in stdout after 5s, just try the expected URL
      setTimeout(() => {
        onUrl(`http://localhost:${port}`);
      }, 5000);
    } catch {
      provider.setError("Failed to start the OpenCode server.");
    }
  }

  dispose(): void {
    if (this.proxyServer) {
      this.proxyServer.close();
      this.proxyServer = undefined;
    }
    if (this.serverProcess) {
      const proc = this.serverProcess;
      this.serverProcess = undefined;
      if (process.platform === "win32" && proc.pid) {
        // With shell:true the direct child is cmd.exe; kill the whole tree
        // so the real opencode process does not keep port 9009 occupied.
        try {
          spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
            windowsHide: true,
            stdio: "ignore",
          });
        } catch {
          proc.kill();
        }
      } else {
        proc.kill();
      }
    }
  }

  // Quick health check to see if a server from a previous session is still alive.
  private async isServerAlive(url: string): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      return res.ok;
    } catch {
      return false;
    }
  }

  private async isPortAvailable(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const tester = net.createServer();
      tester.once("error", () => resolve(false));
      tester.once("listening", () => {
        tester.close(() => resolve(true));
      });
      tester.listen(port, "127.0.0.1");
    });
  }
}
