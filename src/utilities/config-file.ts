import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export type ConfigData = Record<string, unknown>;

export function readConfigFile(filePath: string): ConfigData {
  if (!existsSync(filePath)) {
    return {};
  }
  const parsed: unknown = JSON.parse(readFileSync(filePath, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Invalid config file: ${filePath}`);
  }
  return parsed as ConfigData;
}

export function writeConfigFile(filePath: string, data: ConfigData): void {
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}
