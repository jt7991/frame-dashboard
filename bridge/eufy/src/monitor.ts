import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

interface ProcessSample { pid: number; startedAt: string; privateMB: number; workingMB: number }
interface MonitorState { checkedAt: number; issues: string[]; pids: number[]; highMemoryCount: number; pushDisconnectedCount: number }

export function assessRelay(processes: ProcessSample[], logText: string, now: number, previous?: MonitorState) {
  const lines = logText.split(/\r?\n/).map((line) => ({ at: Date.parse(line.slice(0, 24)), text: line.slice(25) }))
    .filter((line) => Number.isFinite(line.at)).sort((a, b) => a.at - b.at);
  const issues: string[] = [];
  const pids = processes.map((process) => process.pid).sort((a, b) => a - b);
  const sameProcesses = JSON.stringify(pids) === JSON.stringify(previous?.pids);
  if (!processes.length) issues.push("relay_stopped");
  if (processes.length > 1) issues.push("multiple_relay_instances");
  const last = lines.at(-1);
  if (processes.length && (!last || now - last.at > 12 * 60_000)) issues.push("status_log_stale_or_missing");
  const recent = lines.filter((line) => line.at >= now - 15 * 60_000);
  const failures = recent.filter((line) => /^Live session ended: (?!session_cancelled\.)[A-Za-z0-9_]+\.$/.test(line.text));
  const lastUpload = lines.filter((line) => line.text === "Live video: first complete silent segment uploaded.").at(-1);
  if (failures.length >= 3 && (!lastUpload || lastUpload.at < failures.at(-1)!.at)) issues.push("repeated_video_failures");
  const pushLine = lines.filter((line) => /Eufy push (?:connected\.|disconnected;)|Relay health:.*push=/.test(line.text)).at(-1);
  const disconnected = !!pushLine && /Eufy push disconnected;|push=disconnected/.test(pushLine.text);
  const pushDisconnectedCount = disconnected && processes.length ? (sameProcesses ? previous?.pushDisconnectedCount ?? 0 : 0) + 1 : 0;
  if (pushDisconnectedCount >= 2) issues.push("push_remains_disconnected");
  const highMemory = processes.some((process) => process.privateMB > 512 || process.workingMB > 768);
  const highMemoryCount = highMemory ? (sameProcesses ? previous?.highMemoryCount ?? 0 : 0) + 1 : 0;
  if (highMemoryCount >= 2) issues.push("sustained_high_memory");
  const issueChanged = JSON.stringify(issues) !== JSON.stringify(previous?.issues ?? []);
  const restarted = !!previous && previous.pids.length > 0 && pids.length > 0 && !sameProcesses;
  const recovered = !!previous?.issues.length && !issues.length;
  const notify = issueChanged || restarted;
  const state: MonitorState = { checkedAt: now, issues, pids, highMemoryCount, pushDisconnectedCount };
  return {
    state,
    report: {
      checkedAt: new Date(now).toISOString(), status: issues.length ? "attention" : "healthy", notify,
      event: recovered ? "recovered" : restarted ? "restarted" : issueChanged ? "new_issue" : previous ? "unchanged" : "baseline",
      issues, processes, lastStatusAt: last ? new Date(last.at).toISOString() : null,
      recentFailureCount: failures.length,
      // Export only fixed error-code tokens, never whole log messages or SDK payloads.
      recentFailureCodes: failures.slice(-3).map((line) => /^Live session ended: ([A-Za-z0-9_]+)\.$/.exec(line.text)![1]),
      lastSuccessfulUploadAt: lastUpload ? new Date(lastUpload.at).toISOString() : null,
    },
  };
}

async function monitor(): Promise<void> {
  const stateDirectory = join(dirname(fileURLToPath(import.meta.url)), "..", ".state");
  const monitorPath = join(stateDirectory, "relay-monitor-status.json");
  const command = `$items = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object {
    $_.CommandLine -match '(?:^|\\s)["'']?dist[\\\\/]cli\\.js(?:["'']?\\s|$)' -and $_.CommandLine -match '--env-file'
  } | ForEach-Object { $p = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; if ($p) {
    [PSCustomObject]@{pid=$p.Id; startedAt=$p.StartTime.ToUniversalTime().ToString('o');
      privateMB=[math]::Round($p.PrivateMemorySize64/1MB,1); workingMB=[math]::Round($p.WorkingSet64/1MB,1)}
  }}); ConvertTo-Json -InputObject $items -Compress`;
  const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command],
    { windowsHide: true, timeout: 10_000, maxBuffer: 65536 });
  const processes = JSON.parse(stdout.trim()) as ProcessSample[];
  if (!Array.isArray(processes) || processes.some((process) => !Number.isSafeInteger(process.pid))) throw new Error("invalid_process_inventory");
  let previous: MonitorState | undefined;
  try { previous = JSON.parse(await readFile(monitorPath, "utf8")) as MonitorState; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("monitor_state_unavailable"); }
  const logs = await Promise.all(["relay-status.previous.log", "relay-status.log"].map(async (name) => {
    try { return await readFile(join(stateDirectory, name), "utf8"); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return ""; throw new Error("status_log_unavailable"); }
  }));
  const result = assessRelay(processes, logs.join("\n"), Date.now(), previous);
  await writeFile(monitorPath, JSON.stringify(result.state), { mode: 0o600 });
  process.stdout.write(JSON.stringify(result.report) + "\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void monitor().catch(() => { process.stdout.write('{"status":"monitor_error","notify":true,"issues":["monitor_check_failed"]}\n'); process.exitCode = 1; });
}
