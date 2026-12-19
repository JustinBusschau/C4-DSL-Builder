import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest';
import { CliLogger } from './cli-logger.js';

vi.mock('./config-file.js', () => {
  return {
    readConfigFile: vi.fn(function (): Record<string, unknown> {
      throw new Error('readConfigFile failure');
    }),
    writeConfigFile: vi.fn(),
  };
});

vi.mock('inquirer', () => ({
  default: {
    prompt: vi.fn(),
  },
}));

const mockLogger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  log: vi.fn(),
};

vi.mock('../utilities/cli-logger.js', () => ({
  CliLogger: vi.fn(function () {
    return mockLogger;
  }),
}));

import { ConfigManager } from './config-manager.js';

describe('ConfigManager', () => {
  const logSpy = new CliLogger('ConfigManager.Constructor.test', 'debug');
  let manager: ConfigManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new ConfigManager(logSpy);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('handles config file read failure: get', async () => {
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(logSpy.error).toHaveBeenCalledWith(
      'Error accessing config store.',
      Error('readConfigFile failure'),
    );
  });

  it('handles config file read failure: set', async () => {
    const result = manager.setConfigValue('someKey', 'someValue');
    expect(result).toBe(undefined);
    expect(logSpy.error).toHaveBeenCalledWith(
      'Error accessing config store.',
      Error('readConfigFile failure'),
    );
  });

  it('handles config file read failure: delete', async () => {
    const result = manager.deleteConfig('someKey');
    expect(result).toBe(undefined);
    expect(logSpy.error).toHaveBeenCalledWith(
      'Error accessing config store.',
      Error('readConfigFile failure'),
    );
  });

  it('handles config file read failure: reset', async () => {
    const result = manager.resetConfig();
    expect(result).toBe(undefined);
    expect(logSpy.error).toHaveBeenCalledWith(
      'Error accessing config store.',
      Error('readConfigFile failure'),
    );
  });
});
