import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs-extra';
import path from 'node:path';
import os from 'node:os';

import { readConfigFile, writeConfigFile } from './config-file.js';
import { ConfigManager } from './config-manager.js';
import { CliLogger } from './cli-logger.js';
import * as Constants from '../types/constants.js';

describe('config-file', () => {
  let tmpDir: string;
  let configPath: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'config-file-test-'));
    configPath = path.join(tmpDir, 'test-config.json');
  });

  afterEach(async () => {
    await fs.remove(tmpDir);
  });

  it('readConfigFile returns an empty object when the file is missing', () => {
    expect(readConfigFile(configPath)).toEqual({});
  });

  it('readConfigFile parses stored values', async () => {
    await fs.writeFile(configPath, JSON.stringify({ a: 'b', n: 1 }));
    expect(readConfigFile(configPath)).toEqual({ a: 'b', n: 1 });
  });

  it('readConfigFile throws for non-object content', async () => {
    await fs.writeFile(configPath, JSON.stringify(['a']));
    expect(() => readConfigFile(configPath)).toThrow('Invalid config file');
  });

  it('readConfigFile throws for invalid JSON', async () => {
    await fs.writeFile(configPath, '{nope');
    expect(() => readConfigFile(configPath)).toThrow();
  });

  it('writeConfigFile writes two-space JSON with a trailing newline', async () => {
    writeConfigFile(configPath, { projectName: 'Demo', rootFolder: 'src' });
    const raw = await fs.readFile(configPath, 'utf8');
    expect(raw).toBe('{\n  "projectName": "Demo",\n  "rootFolder": "src"\n}\n');
  });

  it('writeConfigFile leaves the file mode alone', async () => {
    await fs.writeFile(configPath, '{}');
    await fs.chmod(configPath, 0o640);

    writeConfigFile(configPath, { a: 1 });

    const stat = await fs.stat(configPath);
    expect(stat.mode & 0o777).toBe(0o640);
  });
});

describe('ConfigManager with a real .c4dslbuilder file', () => {
  let tmpDir: string;
  let configPath: string;
  let previousCwd: string;
  let logger: CliLogger;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'config-manager-it-'));
    previousCwd = process.cwd();
    process.chdir(tmpDir);
    configPath = path.join(tmpDir, Constants.CONFIG_FILENAME);
    logger = new CliLogger('ConfigManager.integration.test');
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    vi.spyOn(logger, 'log').mockImplementation(() => {});
  });

  afterEach(async () => {
    process.chdir(previousCwd);
    await fs.remove(tmpDir);
    vi.restoreAllMocks();
  });

  it('leaves .c4dslbuilder byte-for-byte unchanged when reading config', async () => {
    const original = '{\n    "projectName": "Demo",\n    "rootFolder": "src"\n}\n';
    await fs.writeFile(configPath, original);
    await fs.chmod(configPath, 0o644);
    const bytesBefore = await fs.readFile(configPath);
    const modeBefore = (await fs.stat(configPath)).mode;

    const manager = new ConfigManager(logger);
    manager.getStrConfigValue('projectName');
    manager.getBoolConfigValue('embedMermaidDiagrams');
    manager.getNumConfigValue('servePort');
    manager.listConfig();
    await manager.getAllStoredConfig();

    expect(await fs.readFile(configPath)).toEqual(bytesBefore);
    expect((await fs.stat(configPath)).mode).toBe(modeBefore);
  });

  it('changes only the edited key and keeps a trailing newline', async () => {
    await fs.writeFile(configPath, '{\n  "projectName": "Demo",\n  "rootFolder": "src"\n}\n');
    await fs.chmod(configPath, 0o644);

    const manager = new ConfigManager(logger);
    manager.setConfigValue('rootFolder', 'source');

    expect(await fs.readFile(configPath, 'utf8')).toBe(
      '{\n  "projectName": "Demo",\n  "rootFolder": "source"\n}\n',
    );
    expect((await fs.stat(configPath)).mode & 0o777).toBe(0o644);
  });

  it('creates the config file if it does not exist', async () => {
    const manager = new ConfigManager(logger);
    manager.setConfigValue('projectName', 'New Project');

    expect(await fs.readFile(configPath, 'utf8')).toBe('{\n  "projectName": "New Project"\n}\n');
  });
});
