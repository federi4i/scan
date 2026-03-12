type LogLevel = "info" | "debug" | "warn" | "error" | "success";

interface LogEntry {
  id: number;
  timestamp: number;
  level: LogLevel;
  source: string;
  message: string;
  data?: Record<string, any>;
}

const MAX_LOGS = 500;
let logs: LogEntry[] = [];
let nextId = 1;

export function scanLog(level: LogLevel, source: string, message: string, data?: Record<string, any>) {
  const entry: LogEntry = {
    id: nextId++,
    timestamp: Date.now(),
    level,
    source,
    message,
    data,
  };
  logs.push(entry);
  if (logs.length > MAX_LOGS) {
    logs = logs.slice(-MAX_LOGS);
  }

  const prefix = `[${source}]`;
  const logMsg = `${prefix} ${message}`;
  switch (level) {
    case "error":
      console.error(logMsg);
      break;
    case "warn":
      console.warn(logMsg);
      break;
    default:
      console.log(logMsg);
  }
}

export function getScanLogs(sinceId?: number, limit?: number): LogEntry[] {
  let result = sinceId ? logs.filter((l) => l.id > sinceId) : logs;
  if (limit) result = result.slice(-limit);
  return result;
}

export function clearScanLogs() {
  logs = [];
}
