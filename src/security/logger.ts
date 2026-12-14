// The only logger Chort uses. It accepts an event code plus numbers/booleans,
// so media names, URIs, paths and keys cannot be logged by construction.
// Silent in release builds.
type LogData = Record<string, number | boolean>;
type Level = 'info' | 'warn' | 'error';

function write(level: Level, code: string, data?: LogData) {
  if (!__DEV__) return;
  console.log(`[chort] ${level} ${code}${data ? ' ' + JSON.stringify(data) : ''}`);
}

export const logger = {
  info: (code: string, data?: LogData) => write('info', code, data),
  warn: (code: string, data?: LogData) => write('warn', code, data),
  error: (code: string, data?: LogData) => write('error', code, data),
};
