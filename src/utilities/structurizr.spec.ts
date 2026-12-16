import { describe, it, beforeEach, expect, vi, type Mock } from 'vitest';

const mockLogger = {
  log: vi.fn(),
  error: vi.fn(),
};

vi.mock('./cli-logger.js', () => ({
  CliLogger: vi.fn(function () {
    return mockLogger;
  }),
}));

vi.mock('node:child_process', () => ({
  execFileSync: vi.fn(),
}));

vi.mock('./safe-files.js', () => ({
  SafeFiles: vi.fn(function () {
    return { pathExists: vi.fn() };
  }),
}));

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Structurizr } from './structurizr.js';
import { SafeFiles } from './safe-files.js';
import { CliLogger } from './cli-logger.js';

describe('Structurizr (CLI Logger Validated)', () => {
  let structurizr: Structurizr;
  let safeFiles: SafeFiles;
  let logger: CliLogger;

  const rootFolder = '/project';
  const workspaceDsl = 'workspace.dsl';
  const workspacePath = path.join(rootFolder, '_dsl', workspaceDsl);

  beforeEach(() => {
    vi.clearAllMocks();
    logger = new CliLogger('Structurizr.test');
    safeFiles = new SafeFiles();
    structurizr = new Structurizr(logger, safeFiles);
  });

  it('logs and exits early if dslCli is invalid', async () => {
    await structurizr.extractMermaidDiagramsFromDsl('invalid-cli', rootFolder, workspaceDsl);
    expect(mockLogger.error).toHaveBeenCalledWith('Invalid value for dslCli: invalid-cli');
    expect(mockLogger.log).toHaveBeenCalledWith(
      'Invalid dslCli config value. Please check your config and re-try.',
    );
    expect(execFileSync).not.toHaveBeenCalled();
  });

  it('logs and exits if workspace DSL file is missing', async () => {
    (safeFiles.pathExists as Mock).mockResolvedValue(false);
    await structurizr.extractMermaidDiagramsFromDsl('structurizr', rootFolder, workspaceDsl);
    expect(mockLogger.error).toHaveBeenCalledWith(`Workspace file not found: ${workspacePath}`);
    expect(mockLogger.log).toHaveBeenCalledWith(
      'Please make sure the DSL file exists before running this command.',
    );
  });

  it('runs local structurizr when configured and DSL file exists', async () => {
    (safeFiles.pathExists as Mock).mockResolvedValue(true);
    await structurizr.extractMermaidDiagramsFromDsl('structurizr', rootFolder, workspaceDsl);
    expect(mockLogger.log).toHaveBeenCalledWith('Using local structurizr...');
    expect(execFileSync).toHaveBeenCalledWith(
      'structurizr',
      [
        'export',
        '-workspace',
        workspacePath,
        '-format',
        'mermaid',
        '-output',
        path.join(rootFolder, '_diagrams'),
      ],
      { stdio: 'inherit' },
    );
  });

  it('maps the legacy structurizr-cli value to the local structurizr binary', async () => {
    (safeFiles.pathExists as Mock).mockResolvedValue(true);
    await structurizr.extractMermaidDiagramsFromDsl('structurizr-cli', rootFolder, workspaceDsl);
    expect(mockLogger.log).toHaveBeenCalledWith('Using local structurizr...');
    expect(execFileSync).toHaveBeenCalledWith(
      'structurizr',
      [
        'export',
        '-workspace',
        workspacePath,
        '-format',
        'mermaid',
        '-output',
        path.join(rootFolder, '_diagrams'),
      ],
      { stdio: 'inherit' },
    );
  });

  it('passes paths with spaces and shell metacharacters as arguments, not shell text', async () => {
    const trickyRoot = '/project/with space;and&chars';
    const trickyWorkspace = 'work space;rm -rf /.dsl';
    const trickyWorkspacePath = path.join(trickyRoot, '_dsl', trickyWorkspace);
    (safeFiles.pathExists as Mock).mockResolvedValue(true);

    await structurizr.extractMermaidDiagramsFromDsl('structurizr', trickyRoot, trickyWorkspace);

    expect(execFileSync).toHaveBeenCalledWith(
      'structurizr',
      [
        'export',
        '-workspace',
        trickyWorkspacePath,
        '-format',
        'mermaid',
        '-output',
        path.join(trickyRoot, '_diagrams'),
      ],
      { stdio: 'inherit' },
    );
    const [command, args] = vi.mocked(execFileSync).mock.calls[0];
    expect(command).toBe('structurizr');
    expect(args).toEqual(expect.arrayContaining([trickyWorkspacePath]));
    expect(String(args?.join(' '))).toContain('work space;rm -rf /.dsl');
  });

  it('runs docker-based structurizr when configured and DSL file exists', async () => {
    (safeFiles.pathExists as Mock).mockResolvedValue(true);
    await structurizr.extractMermaidDiagramsFromDsl('docker', rootFolder, workspaceDsl);
    expect(mockLogger.log).toHaveBeenCalledWith('Using Dockerized structurizr...');
    expect(execFileSync).toHaveBeenCalledWith(
      'docker',
      ['pull', 'structurizr/structurizr:latest'],
      {
        stdio: 'inherit',
      },
    );

    const expectedArgs = [
      'run',
      '--rm',
      ...(process.getuid && process.getgid
        ? ['--user', `${process.getuid()}:${process.getgid()}`]
        : []),
      '-v',
      `${process.cwd()}:/usr/local/structurizr`,
      'structurizr/structurizr',
      'export',
      '-workspace',
      workspacePath.split(path.sep).join(path.posix.sep),
      '-format',
      'mermaid',
      '-output',
      path.join(rootFolder, '_diagrams').split(path.sep).join(path.posix.sep),
    ];
    expect(execFileSync).toHaveBeenCalledWith('docker', expectedArgs, { stdio: 'inherit' });
  });

  it('omits the --user flag when process.getuid is unavailable', async () => {
    const originalGetuid = process.getuid;
    process.getuid = undefined;
    try {
      (safeFiles.pathExists as Mock).mockResolvedValue(true);
      await structurizr.extractMermaidDiagramsFromDsl('docker', rootFolder, workspaceDsl);
      const dockerRunCall = vi
        .mocked(execFileSync)
        .mock.calls.find(([, args]) => Array.isArray(args) && args[0] === 'run');
      expect(dockerRunCall?.[1]).not.toContain('--user');
    } finally {
      process.getuid = originalGetuid;
    }
  });

  it('omits the --user flag when process.getgid is unavailable', async () => {
    const originalGetgid = process.getgid;
    process.getgid = undefined;
    try {
      (safeFiles.pathExists as Mock).mockResolvedValue(true);
      await structurizr.extractMermaidDiagramsFromDsl('docker', rootFolder, workspaceDsl);
      const dockerRunCall = vi
        .mocked(execFileSync)
        .mock.calls.find(([, args]) => Array.isArray(args) && args[0] === 'run');
      expect(dockerRunCall?.[1]).not.toContain('--user');
    } finally {
      process.getgid = originalGetgid;
    }
  });

  it('logs execution errors', async () => {
    (safeFiles.pathExists as Mock).mockResolvedValue(true);
    (execFileSync as Mock).mockImplementation(() => {
      throw new Error('exec failed');
    });

    await structurizr.extractMermaidDiagramsFromDsl('docker', rootFolder, workspaceDsl);

    expect(mockLogger.error).toHaveBeenCalledWith(
      'Failed to execute DSL command.',
      expect.any(Error),
    );
  });
});
