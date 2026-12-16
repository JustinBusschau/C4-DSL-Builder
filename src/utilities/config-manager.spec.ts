import { describe, it, beforeEach, afterEach, expect, vi, type Mock } from 'vitest';
import { CliLogger } from './cli-logger.js';
import type { BuildConfig } from '../types/build-config.js';
import inquirer from 'inquirer';

const configStoreInstance = {
  get: vi.fn(),
  set: vi.fn(),
  delete: vi.fn(),
  clear: vi.fn(),
};

vi.mock('configstore', () => {
  return {
    default: vi.fn(function () {
      return configStoreInstance;
    }),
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
  passwordHash: '',
  logo: '_resources/logo.png',
  logoAlign: 'left',
  logoPosition: 'above',
  serve: false,
  generateWebsite: false,
};

describe('ConfigManager', () => {
  const logSpy = new CliLogger('ConfigManager.test', 'debug');
  let manager: ConfigManager;

  beforeEach(() => {
    vi.clearAllMocks();
    manager = new ConfigManager(logSpy);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('runs full setConfig flow and stores answers', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue(answers);

    await manager.setConfig();

    for (const [key, value] of Object.entries(answers)) {
      if (key !== 'password') {
        expect(configStoreInstance.set).toHaveBeenCalledWith(key, value);
      }
    }

    expect(logSpy.log).toHaveBeenCalledTimes(2);
    expect(logSpy.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Configure your project settings'),
    );
    expect(logSpy.log).toHaveBeenNthCalledWith(2, expect.stringContaining('Configuration updated'));
  });

  it('hashes and stores password when password protection is enabled', async () => {
    const protectedAnswers = {
      ...answers,
      passwordProtected: true,
      password: 'secret123',
    };
    (inquirer.prompt as unknown as Mock).mockResolvedValue(protectedAnswers);

    await manager.setConfig();

    expect(configStoreInstance.set).toHaveBeenCalledWith(
      'passwordHash',
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
    expect(configStoreInstance.set).toHaveBeenCalledWith('passwordProtected', true);
    expect(configStoreInstance.set).not.toHaveBeenCalledWith('password', expect.anything());
  });

  it('clears password hash when password protection is disabled', async () => {
    const unprotectedAnswers = {
      ...answers,
      passwordProtected: false,
    };
    (inquirer.prompt as unknown as Mock).mockResolvedValue(unprotectedAnswers);

    await manager.setConfig();

    expect(configStoreInstance.delete).toHaveBeenCalledWith('passwordHash');
    expect(configStoreInstance.set).toHaveBeenCalledWith('passwordProtected', false);
  });

  it('neither stores nor clears a password hash when protected but no password given', async () => {
    const protectedAnswers = {
      ...answers,
      passwordProtected: true,
      password: undefined,
    };
    (inquirer.prompt as unknown as Mock).mockResolvedValue(protectedAnswers);

    await manager.setConfig();

    expect(configStoreInstance.set).not.toHaveBeenCalledWith(
      'passwordHash',
      expect.stringMatching(/^[a-f0-9]{64}$/),
    );
    expect(configStoreInstance.delete).not.toHaveBeenCalledWith('passwordHash');
  });

  it('does not store answers whose value is undefined', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue({
      ...answers,
      webTheme: undefined,
    });

    await manager.setConfig();

    expect(configStoreInstance.set).not.toHaveBeenCalledWith('webTheme', expect.anything());
  });

  it('does not store non-primitive answer values', async () => {
    (inquirer.prompt as unknown as Mock).mockResolvedValue({
      ...answers,
      extraOption: { nested: true },
    });

    await manager.setConfig();

    expect(configStoreInstance.set).not.toHaveBeenCalledWith('extraOption', expect.anything());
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
      validate?: (input: string) => string | boolean;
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
      expect(validate('secret')).toBe(true);
      expect(validate('')).toBe('Password cannot be empty');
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
    configStoreInstance.get.mockReturnValue('my-value');
    expect(manager.getStrConfigValue('myKey')).toBe('my-value');
  });

  it('logs and returns empty string for non-string config value', () => {
    configStoreInstance.get.mockReturnValue(true);
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Expected string'));
  });

  it('gets boolean config value when valid boolean', () => {
    configStoreInstance.get.mockReturnValue(true);
    expect(manager.getBoolConfigValue('boolKey')).toBe(true);
  });

  it('parses "yes"/"no" strings as booleans', () => {
    configStoreInstance.get.mockReturnValue('yes');
    expect(manager.getBoolConfigValue('boolKey')).toBe(true);

    configStoreInstance.get.mockReturnValue('no');
    expect(manager.getBoolConfigValue('boolKey')).toBe(false);
  });

  it('logs and returns false for invalid boolean value', () => {
    configStoreInstance.get.mockReturnValue('maybe');
    const result = manager.getBoolConfigValue('boolKey');
    expect(result).toBe(false);
    expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Expected boolean'));
  });

  it('gets number config value when valid', () => {
    configStoreInstance.get.mockReturnValue(12345);
    expect(manager.getNumConfigValue('myKey')).toBe(12345);
  });

  it('logs and returns 0 for non-number config value', () => {
    configStoreInstance.get.mockReturnValue('someValue');
    const result = manager.getNumConfigValue('someKey');
    expect(result).toBe(0);
    expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Expected number'));
  });

  it('calls setConfigValue correctly', () => {
    manager.setConfigValue('someKey', 'someValue');
    expect(configStoreInstance.set).toHaveBeenCalledWith('someKey', 'someValue');
  });

  it('handles setConfigValue when config store cannot be opened', async () => {
    const Configstore = (await import('configstore')).default as unknown as Mock;
    Configstore.mockImplementationOnce(function () {
      throw new Error('boom');
    });
    manager.setConfigValue('someKey', 'someValue');
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('handles getStoredValue when config store cannot be opened', async () => {
    const Configstore = (await import('configstore')).default as unknown as Mock;
    Configstore.mockImplementationOnce(function () {
      throw new Error('boom');
    });
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('calls deleteConfig correctly', () => {
    manager.deleteConfig('someKey');
    expect(configStoreInstance.delete).toHaveBeenCalledWith('someKey');
  });

  it('handles deleteConfig when config store cannot be opened', async () => {
    const Configstore = (await import('configstore')).default as unknown as Mock;
    Configstore.mockImplementationOnce(function () {
      throw new Error('boom');
    });
    manager.deleteConfig('someKey');
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('resets config and logs confirmation', () => {
    configStoreInstance.get.mockReturnValue('DemoProject');
    manager.resetConfig();
    expect(configStoreInstance.clear).toHaveBeenCalled();
    expect(configStoreInstance.set).toHaveBeenCalledWith('projectName', 'DemoProject');

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Configuration has been reset for project DemoProject'),
    );
  });

  it('handles resetConfig when config store cannot be opened', async () => {
    const Configstore = (await import('configstore')).default as unknown as Mock;
    Configstore.mockImplementationOnce(function () {
      throw new Error('boom');
    });
    manager.resetConfig();
    expect(mockLogger.error).toHaveBeenCalledWith('Failed to open config store.');
  });

  it('prints all config values in listConfig()', () => {
    configStoreInstance.get.mockReturnValueOnce(answers.projectName);
    configStoreInstance.get.mockReturnValueOnce(answers.homepageName);
    configStoreInstance.get.mockReturnValueOnce(answers.rootFolder);
    configStoreInstance.get.mockReturnValueOnce(answers.distFolder);
    configStoreInstance.get.mockReturnValueOnce(answers.dslCli);
    configStoreInstance.get.mockReturnValueOnce(answers.workspaceDsl);
    configStoreInstance.get.mockReturnValueOnce(answers.embedMermaidDiagrams);
    configStoreInstance.get.mockReturnValueOnce(answers.pdfCss);
    configStoreInstance.get.mockReturnValueOnce(answers.servePort);
    configStoreInstance.get.mockReturnValueOnce(answers.repoName);
    configStoreInstance.get.mockReturnValueOnce(answers.webTheme);
    configStoreInstance.get.mockReturnValueOnce(answers.webSearch);
    configStoreInstance.get.mockReturnValueOnce(answers.docsifyTemplate);
    configStoreInstance.get.mockReturnValueOnce(answers.passwordProtected);
    configStoreInstance.get.mockReturnValueOnce(answers.logo);
    configStoreInstance.get.mockReturnValueOnce(answers.logoAlign);
    configStoreInstance.get.mockReturnValueOnce(answers.logoPosition);
    configStoreInstance.get.mockReturnValueOnce(answers.serve);
    configStoreInstance.get.mockReturnValueOnce(answers.generateWebsite);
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
    configStoreInstance.get.mockImplementation((key: string) => {
      if (['projectName', 'homepageName', 'logo'].includes(key)) return '';
      if (['rootFolder'].includes(key)) return 'undefined';
      return undefined;
    });

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Project name.*Not set/));
    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Homepage Name.*Not set/));
    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Root Folder.*Not set/));
    expect(logSpy.log).toHaveBeenCalledWith(expect.stringMatching(/Logo.*Not set/));
  });

  it('handles invalid config store instance gracefully', () => {
    const err = new Error('Config store error');
    configStoreInstance.get.mockImplementation(() => {
      throw err;
    });
    const result = manager.getStrConfigValue('someKey');
    expect(result).toBe('');
    expect(logSpy.error).toHaveBeenCalledWith('Error retrieving config value for someKey.', err);
  });

  it('gets all stored config values correctly', async () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('docker')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(true)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce(8000)
      .mockReturnValueOnce('https://github.com/user/repo')
      .mockReturnValueOnce('https://theme.css')
      .mockReturnValueOnce(true)
      .mockReturnValueOnce('')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('')
      .mockReturnValueOnce('left')
      .mockReturnValueOnce('above')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);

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
      passwordHash: '',
      logo: '',
      logoAlign: 'left',
      logoPosition: 'above',
      serve: false,
      generateWebsite: false,
    });
  });

  it('defaults dslCli to structurizr when not docker', async () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('something-else')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(true)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(8000)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('left')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);

    const config = await manager.getAllStoredConfig();

    expect(config.dslCli).toBe('structurizr');
  });

  it('maps a legacy structurizr-cli dslCli value to structurizr', async () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('structurizr-cli')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(true)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(8000)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('left')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);

    const config = await manager.getAllStoredConfig();

    expect(config.dslCli).toBe('structurizr');
  });

  it('normalizes logo alignment and position values when reading stored config', async () => {
    configStoreInstance.get.mockImplementation((key: string) => {
      if (key === 'logoAlign') return 'center';
      if (key === 'logoPosition') return 'below';
      return undefined;
    });

    let config = await manager.getAllStoredConfig();
    expect(config.logoAlign).toBe('center');
    expect(config.logoPosition).toBe('below');

    configStoreInstance.get.mockImplementation((key: string) => {
      if (key === 'logoAlign') return 'right';
      if (key === 'logoPosition') return 'above';
      return undefined;
    });

    config = await manager.getAllStoredConfig();
    expect(config.logoAlign).toBe('right');
    expect(config.logoPosition).toBe('above');
  });

  it('defaults the dslCli prompt to docker when docker is configured', async () => {
    configStoreInstance.get.mockImplementation((key: string) => (key === 'dslCli' ? 'docker' : ''));
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      default?: string;
    }>;
    expect(prompts.find((q) => q.name === 'dslCli')?.default).toBe('docker');
  });

  it('defaults the dslCli prompt to structurizr for legacy structurizr-cli configs', async () => {
    configStoreInstance.get.mockImplementation((key: string) =>
      key === 'dslCli' ? 'structurizr-cli' : '',
    );
    const promptSpy = vi.spyOn(inquirer, 'prompt').mockResolvedValue({} as BuildConfig);

    await manager.setConfig();

    const prompts = promptSpy.mock.calls[0][0] as unknown as Array<{
      name: string;
      default?: string;
    }>;
    expect(prompts.find((q) => q.name === 'dslCli')?.default).toBe('structurizr');
  });

  it('should print valid number when a `number` config value is a number', () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('structurizr-cli')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce(4000)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('left');

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : 4000'),
    );
  });

  it('should print valid number when a `number` config value is a numeric string', () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('structurizr-cli')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce('4000')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('left');

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : 4000'),
    );
  });

  it('should print empty when a `number` config value is non-numeric and log an error', () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('structurizr-cli')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce('not-a-number')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('')
      .mockReturnValueOnce('left');

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : '),
    );
    expect(logSpy.info).toHaveBeenCalledWith('Expected number for servePort, but got string');
  });

  it('should print empty when a `number` config value is empty string and log an error', () => {
    configStoreInstance.get
      .mockReturnValueOnce('DemoProject')
      .mockReturnValueOnce('Home')
      .mockReturnValueOnce('./src')
      .mockReturnValueOnce('./dist')
      .mockReturnValueOnce('structurizr-cli')
      .mockReturnValueOnce('workspace.dsl')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce('_resources/pdf.css')
      .mockReturnValueOnce(undefined)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Port Number'.padEnd(40) + ' : '),
    );
    expect(logSpy.info).toHaveBeenCalledWith('Expected number for servePort, but got undefined');
  });

  it('listConfig correctly prints "No" when a boolean value is false', () => {
    configStoreInstance.get.mockImplementation((key: string) => {
      if (key === 'embedMermaidDiagrams') return false;
      return 'dummy';
    });

    manager.listConfig();

    expect(logSpy.log).toHaveBeenCalledWith(
      expect.stringContaining('Embed Mermaid diagrams?'.padEnd(40) + ' : No'),
    );
  });

  it('preserves false boolean defaults when reconfiguring an existing project', async () => {
    configStoreInstance.get.mockImplementation((key: string) => {
      if (key === 'embedMermaidDiagrams') return false;
      if (key === 'webSearch') return false;
      if (key === 'passwordProtected') return false;
      if (key === 'projectName') return 'My Project';
      return undefined;
    });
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
