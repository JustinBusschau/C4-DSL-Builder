import { describe, it, beforeEach, afterEach, expect, vi, type Mock } from 'vitest';
import { CliLogger } from './cli-logger.js';
import type { BuildConfig } from '../types/build-config.js';
import inquirer from 'inquirer';

let storedData: Record<string, unknown>;
let writtenConfigs: Record<string, unknown>[];

vi.mock('./config-file.js', () => ({
  readConfigFile: vi.fn(),
  writeConfigFile: vi.fn(),
}));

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

import { readConfigFile, writeConfigFile } from './config-file.js';
import { ConfigManager } from './config-manager.js';
import { decryptContent, encryptContent, unwrapDek } from './password-crypto.js';

const answers: BuildConfig = {
  projectName: 'Demo',
  homepageName: 'Home',
  rootFolder: './src',
  distFolder: './dist',
  embedMermaidDiagrams: false,
  dslCli: 'docker',
  workspaceDsl: 'workspace.dsl',
  pdfCss: '_resources/pdf.css',
  servePort: 4000,
  repoName: 'https://github.com/user/repo',
  webTheme: 'https://theme.css',
  webSearch: true,
  docsifyTemplate: 'src/doc.template.js',
  passwordProtected: false,
  passwordSalt: '',
  passwordIterations: 0,
  passwordWrapIv: '',
  passwordWrappedDek: '',
  passwordDek: '',
  logo: '_resources/logo.png',
  logoAlign: 'left',
  logoPosition: 'above',
  serve: false,
  generateWebsite: false,
};

describe('ConfigManager', () => {
  const logSpy = new CliLogger('ConfigManager.test', 'debug');
  let manager: ConfigManager;

  const lastWrite = (): Record<string, unknown> | undefined => writtenConfigs.at(-1);

  beforeEach(() => {
    vi.clearAllMocks();
    storedData = {};
    writtenConfigs = [];
    vi.mocked(readConfigFile).mockImplementation(() => storedData);
    vi.mocked(writeConfigFile).mockImplementation((_filePath, data) => {
      writtenConfigs.push(data);
    });
    manager = new ConfigManager(logSpy);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('runs full setConfig flow and stores answers', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue(answers);

    await manager.setConfig();

    const passwordKeys = new Set([
      'password',
      'passwordHash',
      'passwordSalt',
      'passwordIterations',
      'passwordWrapIv',
      'passwordWrappedDek',
      'passwordDek',
    ]);

    expect(writeConfigFile).toHaveBeenCalledTimes(1);
    for (const [key, value] of Object.entries(answers)) {
      if (!passwordKeys.has(key)) {
        expect(lastWrite()).toMatchObject({ [key]: value });
      }
    }
    expect(lastWrite()).not.toHaveProperty('passwordHash');

    expect(logSpy.log).toHaveBeenCalledTimes(2);
    expect(logSpy.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Configure your project settings'),
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(2, expect.stringContaining('Configuration updated'));
  });

  it('stores password protection key material when protection is enabled', async () => {
    const protectedAnswers = {
      ...answers,
      passwordProtected: true,
      password: 'secret123',
    };
    (inquirer.prompt as unknown as Mock).mockResolvedValue(protectedAnswers);

    await manager.setConfig();

    const written = lastWrite();
    expect(written).toMatchObject({
      passwordProtected: true,
      passwordSalt: expect.any(String),
      passwordIterations: 600000,
      passwordWrapIv: expect.any(String),
      passwordWrappedDek: expect.any(String),
      passwordDek: expect.any(String),
    });
    expect(written).not.toHaveProperty('password');
    expect(written).not.toHaveProperty('passwordHash');

    const dek = unwrapDek('secret123', {
      salt: String(written?.passwordSalt),
      iterations: Number(written?.passwordIterations),
      wrapIv: String(written?.passwordWrapIv),
      wrappedDek: String(written?.passwordWrappedDek),
    });
    expect(dek.toString('base64')).toBe(written?.passwordDek);

    const encrypted = encryptContent('secret markdown', String(written?.passwordDek));
    expect(encrypted).not.toContain('secret markdown');
    expect(decryptContent(encrypted, String(written?.passwordDek))).toBe('secret markdown');
    expect(() =>
      unwrapDek('wrong-password', {
        salt: String(written?.passwordSalt),
        iterations: Number(written?.passwordIterations),
        wrapIv: String(written?.passwordWrapIv),
        wrappedDek: String(written?.passwordWrappedDek),
      }),
    ).toThrow();
  });

  it('clears password protection material when protection is disabled', async () => {
    storedData = {
      passwordProtected: true,
      passwordSalt: 'salt',
      passwordIterations: 600000,
      passwordWrapIv: 'iv',
      passwordWrappedDek: 'wrapped',
      passwordDek: 'dek',
      passwordHash: 'legacy',
    };
    const unprotectedAnswers = {
      ...answers,
      passwordProtected: false,
    };
    (inquirer.prompt as unknown as Mock).mockResolvedValue(unprotectedAnswers);

    await manager.setConfig();

    expect(lastWrite()).not.toHaveProperty('passwordSalt');
    expect(lastWrite()).not.toHaveProperty('passwordIterations');
    expect(lastWrite()).not.toHaveProperty('passwordWrapIv');
    expect(lastWrite()).not.toHaveProperty('passwordWrappedDek');
    expect(lastWrite()).not.toHaveProperty('passwordDek');
    expect(lastWrite()).not.toHaveProperty('passwordHash');
    expect(lastWrite()).toMatchObject({ passwordProtected: false });
  });

  it('keeps existing key material when protection stays enabled without a new password', async () => {
    storedData = {
      passwordProtected: true,
      passwordSalt: 'existing-salt',
      passwordIterations: 600000,
      passwordWrapIv: 'existing-iv',
      passwordWrappedDek: 'existing-wrapped',
      passwordDek: 'existing-dek',
      passwordHash: 'legacy-hash',
    };
    const protectedAnswers = {
      ...answers,
      passwordProtected: true,
      password: undefined,
    };
    (inquirer.prompt as unknown as Mock).mockResolvedValue(protectedAnswers);

    await manager.setConfig();

    expect(lastWrite()).toMatchObject({
      passwordProtected: true,
      passwordSalt: 'existing-salt',
      passwordIterations: 600000,
      passwordWrapIv: 'existing-iv',
      passwordWrappedDek: 'existing-wrapped',
      passwordDek: 'existing-dek',
    });
    expect(lastWrite()).not.toHaveProperty('passwordHash');
  });

  it('does not store answers whose value is undefined', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue({
      ...answers,
      webTheme: undefined,
    });

    await manager.setConfig();

    expect(lastWrite()?.webTheme).toBeUndefined();
  });

  it('does not store non-primitive answer values', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue({
      ...answers,
      extraOption: { nested: true },
    });

    await manager.setConfig();

    expect(lastWrite()).not.toHaveProperty('extraOption');
  });

  it('logs an error and does not write when the config cannot be read during setConfig', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue(answers);
    vi.mocked(readConfigFile).mockImplementation(() => {
      throw new Error('unreadable');
    });

    await manager.setConfig();

    expect(logSpy.error).toHaveBeenCalledWith('Failed to open config store.');
    expect(writeConfigFile).not.toHaveBeenCalled();
  });

  it('logs an error when writing the config file fails', () => {
    vi.mocked(writeConfigFile).mockImplementation(() => {
      throw new Error('read-only file');
    });

    manager.setConfigValue('projectName', 'Demo');

    expect(logSpy.error).toHaveBeenCalledWith('Error writing config store.', expect.any(Error));
  });

  it('should correctly validate project name', async () => {
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      validate?: (input: string) => string | boolean;
    }>;

    const projectNamePrompt = prompts.find((q) => q.name === 'projectName');

    expect(projectNamePrompt).toBeDefined();

    const validate = projectNamePrompt?.validate;
    expect(validate).toBeDefined();

    if (validate) {
      expect(validate('Valid Name')).toBe(true);
      expect(validate('A')).toBe(
        'Name must be at least 2 characters and contain only letters, numbers, spaces, hyphens, or underscores',
      );
      expect(validate('Invalid@Name')).toBe(
        'Name must be at least 2 characters and contain only letters, numbers, spaces, hyphens, or underscores',
      );
      expect(validate('folder/sub')).toBe(
        'Name must be at least 2 characters and contain only letters, numbers, spaces, hyphens, or underscores',
      );
      expect(validate('directory\\folder')).toBe(
        'Name must be at least 2 characters and contain only letters, numbers, spaces, hyphens, or underscores',
      );
      expect(validate('Valid_Name-2')).toBe(true);
    }
  });

  it('should correctly validate URLs', async () => {
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      validate?: (input: string) => string | boolean;
    }>;

    const repoUrlPrompt = prompts.find((q) => q.name === 'repoName');

    expect(repoUrlPrompt).toBeDefined();

    const validate = repoUrlPrompt?.validate;
    expect(validate).toBeDefined();

    if (validate) {
      expect(validate('')).toBe(true);
      expect(validate('https://example.com')).toBe(true);
      expect(validate('not-a-url')).toBe('Please enter a valid URL.');
      expect(validate('ftp://example.com')).toBe(true);
    }
  });

  it('should correctly validate password prompt callbacks', async () => {
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      when?: (answers: { passwordProtected: boolean }) => boolean;
      validate?: (input: string, answers?: { passwordProtected: boolean }) => string | boolean;
    }>;

    const passwordPrompt = prompts.find((q) => q.name === 'password');

    expect(passwordPrompt).toBeDefined();

    const when = passwordPrompt?.when;
    const validate = passwordPrompt?.validate;
    expect(when).toBeDefined();
    expect(validate).toBeDefined();

    if (when) {
      expect(when({ passwordProtected: true })).toBe(true);
      expect(when({ passwordProtected: false })).toBe(false);
    }

    if (validate) {
      expect(validate('secret', { passwordProtected: true })).toBe(true);
      expect(validate('', { passwordProtected: true })).toBe('Password cannot be empty');

      storedData = { ...storedData, passwordDek: 'existing-dek' };
      expect(validate('', { passwordProtected: true })).toBe(true);
    }
  });

  it('should conditionally show logo alignment prompt based on logo input', async () => {
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      when?: (answers: { logo: string }) => boolean;
    }>;

    const logoAlignPrompt = prompts.find((q) => q.name === 'logoAlign');

    expect(logoAlignPrompt).toBeDefined();

    const when = logoAlignPrompt?.when;
    expect(when).toBeDefined();

    if (when) {
      expect(when({ logo: 'logo.png' })).toBe(true);
      expect(when({ logo: '' })).toBe(false);
    }
  });

  it('should conditionally show logo position prompt based on logo input', async () => {
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      when?: (answers: { logo: string }) => boolean;
    }>;

    const logoPositionPrompt = prompts.find((q) => q.name === 'logoPosition');

    expect(logoPositionPrompt).toBeDefined();

    const when = logoPositionPrompt?.when;
    expect(when).toBeDefined();

    if (when) {
      expect(when({ logo: 'logo.png' })).toBe(true);
      expect(when({ logo: '' })).toBe(false);
    }
  });

  it('gets string config value when valid', () => {
    storedData = { myKey: 'my-value' };
    expect(manager.getStrConfigValue('myKey')).toBe('my-value');
  });

  it('logs and returns empty string for non-string config value', () => {
    storedData = { someKey: true };
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Expected string'));
  });

  it('gets boolean config value when valid boolean', () => {
    storedData = { boolKey: true };
    expect(manager.getBoolConfigValue('boolKey')).toBe(true);
  });

  it('parses "yes"/"no" strings as booleans', () => {
    storedData = { boolKey: 'yes' };
    expect(manager.getBoolConfigValue('boolKey')).toBe(true);

    storedData = { boolKey: 'no' };
    expect(manager.getBoolConfigValue('boolKey')).toBe(false);
  });

  it('logs and returns false for invalid boolean value', () => {
    storedData = { boolKey: 'maybe' };
    const result = manager.getBoolConfigValue('boolKey');
    expect(result).toBe(false);
    expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Expected boolean'));
  });

  it('gets number config value when valid', () => {
    storedData = { myKey: 12345 };
    expect(manager.getNumConfigValue('myKey')).toBe(12345);
  });

  it('logs and returns 0 for non-number config value', () => {
    storedData = { someKey: 'someValue' };
    const result = manager.getNumConfigValue('someKey');
    expect(result).toBe(0);
    expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Expected number'));
  });

  it('calls setConfigValue correctly', () => {
    manager.setConfigValue('someKey', 'someValue');
    expect(writeConfigFile).toHaveBeenCalledWith(
      expect.stringContaining('.c4dslbuilder'),
      expect.objectContaining({ someKey: 'someValue' }),
    );
  });

  it('handles setConfigValue when config store cannot be opened', async () => {
    vi.mocked(readConfigFile).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    manager.setConfigValue('someKey', 'someValue');
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('handles getStoredValue when config store cannot be opened', async () => {
    vi.mocked(readConfigFile).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('calls deleteConfig correctly', () => {
    storedData = { someKey: 'someValue', otherKey: 'keep' };
    manager.deleteConfig('someKey');
    expect(lastWrite()).not.toHaveProperty('someKey');
    expect(lastWrite()).toMatchObject({ otherKey: 'keep' });
  });

  it('handles deleteConfig when config store cannot be opened', async () => {
    vi.mocked(readConfigFile).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    manager.deleteConfig('someKey');
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('resets config and logs confirmation', () => {
    storedData = { projectName: 'DemoProject' };
    manager.resetConfig();
    expect(writeConfigFile).toHaveBeenCalledWith(expect.any(String), {
      projectName: 'DemoProject',
    });

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Configuration has been reset for project DemoProject'),
    );
  });

  it('handles resetConfig when config store cannot be opened', async () => {
    vi.mocked(readConfigFile).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    manager.resetConfig();
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('prints all config values in listConfig()', () => {
    storedData = { ...answers };
    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledTimes(18); // 17 for the settable config values, 1 for the header
    expect(logSpy.log).toHaveBeenNthCalledWith(1, expect.stringContaining('Current Configuration'));
    expect(logSpy.log).toHaveBeenNthCalledWith(
      2,
      `${'Project name'.padEnd(40)} : ${answers.projectName}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      3,
      `${'Homepage Name'.padEnd(40)} : ${answers.homepageName}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      4,
      `${'Root Folder'.padEnd(40)} : ${answers.rootFolder}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      5,
      `${'Destination Folder'.padEnd(40)} : ${answers.distFolder}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      6,
      `${'Structurizr DSL CLI to use'.padEnd(40)} : ${answers.dslCli}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      7,
      `${'Where Structurizr starts looking for diagrams to extract'.padEnd(40)} : ${answers.workspaceDsl}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      8,
      `${'Embed Mermaid diagrams?'.padEnd(40)} : ${answers.embedMermaidDiagrams ? 'Yes' : 'No'}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(9, `${'PDF CSS'.padEnd(40)} : ${answers.pdfCss}`);
    expect(logSpy.log).toHaveBeenNthCalledWith(
      10,
      `${'Port Number'.padEnd(40)} : ${answers.servePort}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      11,
      `${'Repo URL'.padEnd(40)} : ${answers.repoName}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      12,
      `${'Docsify stylesheet'.padEnd(40)} : ${answers.webTheme}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      13,
      `${'Enable website search'.padEnd(40)} : ${answers.webSearch ? 'Yes' : 'No'}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      14,
      `${'Docsify template'.padEnd(40)} : ${answers.docsifyTemplate}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      15,
      `${'Password protected'.padEnd(40)} : ${answers.passwordProtected ? 'Yes' : 'No'}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(16, `${'Logo'.padEnd(40)} : ${answers.logo}`);
    expect(logSpy.log).toHaveBeenNthCalledWith(
      17,
      `${'Logo alignment'.padEnd(40)} : ${answers.logoAlign}`,
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(
      18,
      `${'Logo position'.padEnd(40)} : ${answers.logoPosition}`,
    );
  });

  it('prints "Not set" when config value is empty or invalid in listConfig', () => {
    storedData = {
      projectName: '',
      homepageName: '',
      logo: '',
      rootFolder: 'undefined',
    };

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Project name.*Not set/));
    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Homepage Name.*Not set/));
    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Root Folder.*Not set/));
    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Logo.*Not set/));
  });

  it('handles unreadable config file gracefully', () => {
    vi.mocked(readConfigFile).mockImplementation(() => {
      throw new Error('Invalid config file');
    });
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(logSpy.error).toHaveBeenCalledWith('Error accessing config store.', expect.any(Error));
    expect(logSpy.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('gets all stored config values correctly', async () => {
    storedData = {
      projectName: 'DemoProject',
      homepageName: 'Home',
      rootFolder: './src',
      distFolder: './dist',
      dslCli: 'docker',
      workspaceDsl: 'workspace.dsl',
      embedMermaidDiagrams: true,
      pdfCss: '_resources/pdf.css',
      servePort: 8000,
      repoName: 'https://github.com/user/repo',
      webTheme: 'https://theme.css',
      webSearch: true,
      docsifyTemplate: '',
      passwordProtected: false,
      passwordSalt: '',
      passwordIterations: 0,
      passwordWrapIv: '',
      passwordWrappedDek: '',
      passwordDek: '',
      logo: '',
      logoAlign: 'left',
      logoPosition: 'above',
      serve: false,
      generateWebsite: false,
    };

    const config = await manager.getAllStoredConfig();

    expect(config).toEqual<BuildConfig>({
      projectName: 'DemoProject',
      homepageName: 'Home',
      rootFolder: './src',
      distFolder: './dist',
      dslCli: 'docker',
      workspaceDsl: 'workspace.dsl',
      embedMermaidDiagrams: true,
      pdfCss: '_resources/pdf.css',
      servePort: 8000,
      repoName: 'https://github.com/user/repo',
      webTheme: 'https://theme.css',
      webSearch: true,
      docsifyTemplate: '',
      passwordProtected: false,
      passwordSalt: '',
      passwordIterations: 0,
      passwordWrapIv: '',
      passwordWrappedDek: '',
      passwordDek: '',
      logo: '',
      logoAlign: 'left',
      logoPosition: 'above',
      serve: false,
      generateWebsite: false,
    });
  });

  it('defaults dslCli to structurizr when not docker', async () => {
    storedData = { ...answers, dslCli: 'something-else' };

    const config = await manager.getAllStoredConfig();

    expect(config.dslCli).toBe('structurizr');
  });

  it('disables legacy hash-only password protection and warns', async () => {
    storedData = {
      ...answers,
      passwordProtected: true,
      passwordHash: 'legacyhash',
      passwordDek: '',
      passwordSalt: '',
      passwordWrapIv: '',
      passwordWrappedDek: '',
      passwordIterations: 0,
    };

    const config = await manager.getAllStoredConfig();

    expect(config.passwordProtected).toBe(false);
    expect(logSpy.warn).toHaveBeenCalledWith(expect.stringContaining('older format'));
  });

  it('disables password protection when key material is missing and warns', async () => {
    storedData = {
      ...answers,
      passwordProtected: true,
      passwordHash: '',
      passwordDek: '',
      passwordSalt: '',
      passwordWrapIv: '',
      passwordWrappedDek: '',
      passwordIterations: 0,
    };

    const config = await manager.getAllStoredConfig();

    expect(config.passwordProtected).toBe(false);
    expect(logSpy.warn).toHaveBeenCalledWith(expect.stringContaining('key material is missing'));
  });

  it('maps a legacy structurizr-cli dslCli value to structurizr', async () => {
    storedData = { ...answers, dslCli: 'structurizr-cli' };

    const config = await manager.getAllStoredConfig();

    expect(config.dslCli).toBe('structurizr');
  });

  it('normalizes logo alignment and position values when reading stored config', async () => {
    storedData = { logoAlign: 'center', logoPosition: 'below' };

    let config = await manager.getAllStoredConfig();
    expect(config.logoAlign).toBe('center');
    expect(config.logoPosition).toBe('below');

    storedData = { logoAlign: 'right', logoPosition: 'above' };

    config = await manager.getAllStoredConfig();
    expect(config.logoAlign).toBe('right');
    expect(config.logoPosition).toBe('above');
  });

  it('defaults the dslCli prompt to docker when docker is configured', async () => {
    storedData = { dslCli: 'docker' };
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      default?: string;
    }>;
    expect(prompts.find((q) => q.name === 'dslCli')?.default).toBe('docker');
  });

  it('defaults the dslCli prompt to structurizr for legacy structurizr-cli configs', async () => {
    storedData = { dslCli: 'structurizr-cli' };
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      default?: string;
    }>;
    expect(prompts.find((q) => q.name === 'dslCli')?.default).toBe('structurizr');
  });

  it('should print valid number when a `number` config value is a number', () => {
    storedData = { ...answers, servePort: 4000 };

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : 4000'),
    );
  });

  it('should print valid number when a `number` config value is a numeric string', () => {
    storedData = { ...answers, servePort: '4000' as unknown as number };

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : 4000'),
    );
  });

  it('should print empty when a `number` config value is non-numeric and log an error', () => {
    storedData = { ...answers, servePort: 'not-a-number' as unknown as number };

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : '),
    );
    expect(logSpy.info).toHaveBeenCalledWith('Expected number for servePort, but got string');
  });

  it('should print empty when a `number` config value is empty string and log an error', () => {
    storedData = { ...answers, servePort: undefined as unknown as number };

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : '),
    );
    expect(logSpy.info).toHaveBeenCalledWith('Expected number for servePort, but got undefined');
  });

  it('listConfig correctly prints "No" when a boolean value is false', () => {
    storedData = { embedMermaidDiagrams: false };

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Embed Mermaid diagrams?'.padEnd(40) + ' : No'),
    );
  });

  it('preserves false boolean defaults when reconfiguring an existing project', async () => {
    storedData = {
      embedMermaidDiagrams: false,
      webSearch: false,
      passwordProtected: false,
      projectName: 'My Project',
    };
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({
      ...answers,
      embedMermaidDiagrams: false,
      webSearch: false,
      passwordProtected: false,
    });

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      default?: unknown;
    }>;

    expect(prompts.find((question) => question.name === 'embedMermaidDiagrams')?.default).toBe(
      false,
    );
    expect(prompts.find((question) => question.name === 'webSearch')?.default).toBe(false);
    expect(prompts.find((question) => question.name === 'passwordProtected')?.default).toBe(false);
  });

  it('does not ask about project templates when reconfiguring an existing project', async () => {
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue(answers);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{ name: string }>;
    expect(prompts.map((question) => question.name)).not.toContain('projectTemplate');
  });
});
