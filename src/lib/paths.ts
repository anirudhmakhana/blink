import os from "node:os";
import path from "node:path";

export type BlinkPaths = {
  home: string;
  configFile: string;
  schemaDir: string;
  sessionsDir: string;
  dashboardsDir: string;
  logsDir: string;
  exportsDir: string;
  logFile: string;
};

export function resolveBlinkPaths(homeOverride?: string): BlinkPaths {
  const home = homeOverride ?? process.env.BLINK_HOME ?? path.join(os.homedir(), ".blink");
  const configFile = path.join(home, "config.json");
  const schemaDir = path.join(home, "schema");
  const sessionsDir = path.join(home, "sessions");
  const dashboardsDir = path.join(home, "dashboards");
  const logsDir = path.join(home, "logs");
  const exportsDir = path.join(home, "exports");
  const logFile = path.join(logsDir, "blink.log");

  return {
    home,
    configFile,
    schemaDir,
    sessionsDir,
    dashboardsDir,
    logsDir,
    exportsDir,
    logFile
  };
}
