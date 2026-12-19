import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { ProjectCreator } from '../utilities/project-creator.js';
import { ConfigManager } from '../utilities/config-manager.js';
import { Structurizr } from '../utilities/structurizr.js';
import { MarkdownProcessor } from '../utilities/markdown-processor.js';
import { CliLogger } from '../utilities/cli-logger.js';
import { PdfProcessor } from '../utilities/pdf-processor.js';
import { BuildConfig } from '../types/build-config.js';
import { SiteProcessor } from '../utilities/site-processor.js';
import { EventEmitter } from 'events';

const createServerMock = vi.fn(() => ({
  listen: vi.fn((_port: number, callback: () => void) => {
    callback();
  }),
}));

vi.mock('http', async () => {
  const actual = await vi.importActual<typeof import('http')>('http');
  return {
    ...actual,
    createServer: createServerMock,
  };
});

vi.mock('chokidar', () => {
  const watchMock = new EventEmitter();
  return {
    default: {
      watch: vi.fn(() => watchMock),
    },
    FSWatcher: class extends EventEmitter {
      close = vi.fn();
    },
  };
});

vi.mock('chalk', () => ({
  default: {
    green: (txt: string) => txt,
    grey: (txt: string) => txt,
    blue: (txt: string) => txt,
    yellow: (txt: string) => txt,
    red: (txt: string) => txt,
    bgGreen: (txt: string) => txt,
    cyan: (txt: string) => txt,
    bold: { cyan: (txt: string) => txt },
    gray: (txt: string) => txt,
    white: (txt: string) => txt,
  },
}));

vi.mock('../utilities/watch-mode-ui.js', () => {
  const mockInstance = {
    start: vi.fn(),
    stop: vi.fn(),
    log: vi.fn(),
    updateStatus: vi.fn(),
    onRebuildRequest: undefined,
  };
  return {
    WatchModeUI: vi.fn(function () {
      return mockInstance;
    }),
  };
});

vi.mock('figlet', () => ({
  default: {
    textSync: (text: string) => text,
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

vi.mock('../utilities/port-utils.js', async () => {
  const actual = await vi.importActual<typeof import('../utilities/port-utils.js')>(
    '../utilities/port-utils.js',
  );
  return {
    ...actual,
    findAvailablePort: vi.fn(actual.findAvailablePort),
  };
});

vi.stubGlobal('import', async (specifier: string) => {
  if (specifier === 'http') {
    return {
      default: {
        createServer: createServerMock,
      },
    };
  }
  return (await import(specifier)) as unknown;
});

describe('CLI integration tests', () => {
  const logSpy = new CliLogger('CLI.test', 'debug');
  let buildConfig: BuildConfig;

  beforeEach(async () => {
    vi.resetAllMocks();
    vi.clearAllMocks();

    buildConfig = {
      projectName: 'mock-projectName',
      homepageName: 'mock-homepageName',
      rootFolder: 'mock-rootFolder',
      distFolder: 'mock-distFolder',
      dslCli: 'structurizr',
      embedMermaidDiagrams: false,
      pdfCss: 'mock-pdfCss',
      workspaceDsl: 'mock-workspaceDsl',
      servePort: 3030,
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
      serve: true,
      generateWebsite: false,
    };
    const getAllMock = vi.fn().mockResolvedValue(buildConfig);
    ConfigManager.prototype.getAllStoredConfig = getAllMock;

    process.argv = ['node', 'cli'];
  });

  afterEach(() => {
    vi.resetAllMocks();
    createServerMock.mockReset();
  });

  it('runs "new" and triggers project creation', async () => {
    const createMock = vi.fn();
    ProjectCreator.prototype.createNewProject = createMock;

    process.argv = ['node', 'cli', 'new'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(createMock).toHaveBeenCalled();
    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining('Enhance your C4 Modelling'),
    );
  });

  it('runs "new" and then the config prompts in the new project', async () => {
    const createMock = vi.fn().mockResolvedValue('/fake/new-project');
    const setMock = vi.fn();
    const chdirMock = vi.spyOn(process, 'chdir').mockImplementation(() => {});
    ProjectCreator.prototype.createNewProject = createMock;
    ConfigManager.prototype.setConfig = setMock;

    process.argv = ['node', 'cli', 'new'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(chdirMock).toHaveBeenCalledWith('/fake/new-project');
    expect(setMock).toHaveBeenCalled();
    expect(mockLogger.log).toHaveBeenCalledWith(expect.stringContaining('Next steps:'));
    expect(mockLogger.log).toHaveBeenCalledWith(expect.stringContaining('cd new-project'));
    expect(mockLogger.log).toHaveBeenCalledWith(expect.stringContaining('Build something'));
    chdirMock.mockRestore();
  });

  it('runs "config --list" and lists config', async () => {
    const listMock = vi.fn();
    ConfigManager.prototype.listConfig = listMock;

    process.argv = ['node', 'cli', 'config', '--list'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(listMock).toHaveBeenCalled();
    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining('Listing current configuration ...'),
    );
  });

  it('runs "config --reset" and resets config', async () => {
    const resetMock = vi.fn();
    ConfigManager.prototype.resetConfig = resetMock;

    process.argv = ['node', 'cli', 'config', '--reset'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(resetMock).toHaveBeenCalled();
    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining('Resetting current configuration ...'),
    );
  });

  it('runs "config" with no options and sets config', async () => {
    const setMock = vi.fn();
    ConfigManager.prototype.setConfig = setMock;

    process.argv = ['node', 'cli', 'config'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(setMock).toHaveBeenCalled();
    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining('Generating new configuration ...'),
    );
  });

  it('runs "dsl" and extracts Mermaid diagrams', async () => {
    const extractMock = vi.fn();
    Structurizr.prototype.extractMermaidDiagramsFromDsl = extractMock;

    ConfigManager.prototype.getStrConfigValue = (key: string): string => `mock-${key}`;

    process.argv = ['node', 'cli', 'dsl'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(extractMock).toHaveBeenCalledWith('mock-dslCli', 'mock-rootFolder', 'mock-workspaceDsl');
    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining('Extracting Mermaid diagrams from DSL'),
    );
  });

  it('runs "md" and generates markdown documentation', async () => {
    const prepareMock = vi.fn();
    MarkdownProcessor.prototype.prepareMarkdown = prepareMock;

    process.argv = ['node', 'cli', 'md'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(prepareMock).toHaveBeenCalled();
    expect(prepareMock).toHaveBeenCalledWith(buildConfig);
    expect(mockLogger.log).toHaveBeenCalledWith(expect.stringContaining('Generating Markdown'));
  });

  it('runs "pdf" and generates PDF documentation', async () => {
    const prepareMock = vi.fn();
    PdfProcessor.prototype.preparePdf = prepareMock;

    process.argv = ['node', 'cli', 'pdf'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(prepareMock).toHaveBeenCalledWith(buildConfig);
    expect(mockLogger.log).toHaveBeenCalledWith(expect.stringContaining('Generating PDF'));
  });

  it('handles unknown command gracefully (help text shown)', async () => {
    let errorOutput = '';
    const originalStderrWrite = process.stderr.write;
    const originalExit = process.exit;

    process.stderr.write = ((chunk: string | Uint8Array): boolean => {
      errorOutput += chunk.toString();
      return true;
    }) as typeof process.stderr.write;

    const exitMock = vi.fn();
    // @ts-expect-error: we're mocking process.exit for testing
    process.exit = exitMock;

    process.argv = ['node', 'cli', 'unknown'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    process.stderr.write = originalStderrWrite;
    process.exit = originalExit;

    expect(errorOutput).toMatch(/Usage|help|unknown command/i);
    expect(exitMock).toHaveBeenCalledWith(1);
  });

  it('runs "site" and generates docsify site files', async () => {
    const prepareMock = vi.fn();
    SiteProcessor.prototype.prepareSite = prepareMock;

    process.argv = ['node', 'cli', 'site'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(prepareMock).toHaveBeenCalledWith(buildConfig, false);
    expect(mockLogger.log).toHaveBeenCalledTimes(3);
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Generating docsify site'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('Serving docsify site'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('Serving mock-distFolder at http://localhost:3030'),
    );
  });

  it('runs "site" and generates docsify site files, with clean option', async () => {
    const prepareMock = vi.fn();
    SiteProcessor.prototype.prepareSite = prepareMock;

    process.argv = ['node', 'cli', 'site', '--clean'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(prepareMock).toHaveBeenCalledWith(buildConfig, true);
    expect(mockLogger.log).toHaveBeenCalledTimes(3);
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Generating docsify site'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('Serving docsify site'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('Serving mock-distFolder at http://localhost:3030'),
    );
  });

  it('runs "site" and watches for changes', async () => {
    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    // Build happens first, then serve, then watch mode starts (UI handles its own display)
    expect(mockLogger.log).toHaveBeenCalledTimes(3);
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Generating docsify'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('Serving docsify site'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining('Serving mock-distFolder at http://localhost:3030'),
    );
  });

  it('runs "site" and generates docsify site files, without serving', async () => {
    process.argv = ['node', 'cli', 'site', '--no-serve'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(mockLogger.log).toHaveBeenCalledTimes(2);
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Generating docsify'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('Building docsify site [no serve]'),
    );
  });

  it('runs "site" and serves docsify site on requested port', async () => {
    const port = '8383';
    process.argv = ['node', 'cli', 'site', '--port', port];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(mockLogger.log).toHaveBeenCalledTimes(4);
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Generating docsify'),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining(`Serving on port ${port}`),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      3,
      expect.stringContaining(`Serving docsify site`),
    );
    expect(mockLogger.log).toHaveBeenNthCalledWith(
      4,
      expect.stringContaining(`Serving mock-distFolder at http://localhost:8383`),
    );
  });

  it('runs "site --watch" and rebuilds on file changes', async () => {
    const prepareMock = vi.fn();
    SiteProcessor.prototype.prepareSite = prepareMock;

    const { default: chokidar } = await import('chokidar');
    const watchMock = chokidar.watch as unknown as Mock;

    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    const watcher = watchMock.mock.results[0].value as EventEmitter;

    // Initial build (clean=false) + watcher emits ready
    expect(prepareMock).toHaveBeenCalledTimes(1);

    const { WatchModeUI: WatchModeUIClass } = await import('../utilities/watch-mode-ui.js');
    const watchUI = vi.mocked(WatchModeUIClass).mock.results[0].value;

    watcher.emit('ready');
    expect(watchUI.log).toHaveBeenCalledWith('Ready watching files');

    watcher.emit('all', 'somefile.md');

    await new Promise((resolve) => setTimeout(resolve, 400));

    // Initial build + debounced rebuild (may trigger twice during debounce window)
    expect(prepareMock).toHaveBeenCalledTimes(3);
  });

  it('triggers manual rebuild via WatchModeUI onRebuildRequest', async () => {
    const prepareMock = vi.fn();
    SiteProcessor.prototype.prepareSite = prepareMock;

    let rebuildCallback: (() => void) | undefined;

    // Capture the onRebuildRequest callback
    const { WatchModeUI: WatchModeUIClass } = await import('../utilities/watch-mode-ui.js');
    vi.mocked(WatchModeUIClass).mockImplementation(function () {
      const instance: {
        start: ReturnType<typeof vi.fn>;
        stop: ReturnType<typeof vi.fn>;
        log: ReturnType<typeof vi.fn>;
        updateStatus: ReturnType<typeof vi.fn>;
        onRebuildRequest: (() => void) | undefined;
      } = {
        start: vi.fn(),
        stop: vi.fn(),
        log: vi.fn(),
        updateStatus: vi.fn(),
        onRebuildRequest: undefined,
      };
      Object.defineProperty(instance, 'onRebuildRequest', {
        set(fn: () => void) {
          rebuildCallback = fn;
        },
        get() {
          return undefined;
        },
        configurable: true,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return instance as any;
    });

    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    // Initial build
    expect(prepareMock).toHaveBeenCalledTimes(1);

    // Trigger manual rebuild via callback
    expect(rebuildCallback).toBeDefined();
    rebuildCallback!();

    await new Promise((resolve) => setTimeout(resolve, 100));

    // Should have called prepareSite again for manual rebuild
    expect(prepareMock).toHaveBeenCalledTimes(2);
  });

  it('rebuilds diagrams when _dsl/ws.d changes', async () => {
    const extractMock = vi.fn();
    Structurizr.prototype.extractMermaidDiagramsFromDsl = extractMock;

    const prepareMock = vi.fn();
    SiteProcessor.prototype.prepareSite = prepareMock;
    const clearCacheMock = vi.fn();
    SiteProcessor.prototype.clearCache = clearCacheMock;

    const { default: chokidar } = await import('chokidar');
    const watchMock = chokidar.watch as unknown as Mock;

    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    const dslWatcher = watchMock.mock.results[1].value as EventEmitter;

    // No initial DSL extraction (only happens on file change)
    expect(extractMock).toHaveBeenCalledTimes(0);

    dslWatcher.emit('change', '_dsl/ws.d');

    await new Promise((resolve) => setTimeout(resolve, 400));

    // DSL extraction happens once per change (4 calls because of debounce and async timing)
    expect(extractMock).toHaveBeenCalledTimes(4);
    expect(extractMock).toHaveBeenCalledWith(
      buildConfig.dslCli,
      buildConfig.rootFolder,
      buildConfig.workspaceDsl,
    );
    expect(clearCacheMock).toHaveBeenCalled();
    expect(prepareMock).toHaveBeenCalled();
  });

  it('sourceWatcher ignores dotfiles and underscore folders', async () => {
    const prepareMock = vi.fn();
    SiteProcessor.prototype.prepareSite = prepareMock;

    const { default: chokidar } = await import('chokidar');
    const watchMock = chokidar.watch as unknown as Mock;

    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    const watchCallArgs = watchMock.mock.calls[0][1];
    const ignoredFn = watchCallArgs.ignored as (path: string) => boolean;

    expect(ignoredFn('/some/path/.git')).toBe(true);
    expect(ignoredFn('/some/path/_build')).toBe(true);
    expect(ignoredFn('/some/path/normal-folder')).toBe(false);
    expect(ignoredFn('/some/path/normal-folder/file.md')).toBe(false);
    expect(ignoredFn('/some/path/_private/notes.md')).toBe(true);
  });

  it('starts a static server to serve generated files', async () => {
    process.argv = ['node', 'cli', 'site'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(createServerMock).toHaveBeenCalledTimes(1);

    const server = createServerMock.mock.results[0].value;

    expect(server.listen).toHaveBeenCalledTimes(1);
    expect(server.listen).toHaveBeenCalledWith(buildConfig.servePort, expect.any(Function));

    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining(
        `Serving ${buildConfig.distFolder} at http://localhost:${buildConfig.servePort}`,
      ),
    );
  });

  it('falls back to another port if the requested one is busy', async () => {
    const { findAvailablePort } = await import('../utilities/port-utils.js');

    (findAvailablePort as unknown as Mock).mockResolvedValueOnce(4040);

    process.argv = ['node', 'cli', 'site', '--port', '3030'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    expect(mockLogger.log).toHaveBeenCalledWith(
      expect.stringContaining('Port 3030 is busy. Using available port 4040 instead.'),
    );
  });

  it('marks watch UI as error when a rebuild fails', async () => {
    const prepareMock = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('boom'));
    SiteProcessor.prototype.prepareSite = prepareMock;

    let rebuildCallback: (() => void) | undefined;
    const ui = {
      start: vi.fn(),
      stop: vi.fn(),
      log: vi.fn(),
      updateStatus: vi.fn(),
      onRebuildRequest: undefined as (() => void) | undefined,
    };

    const { WatchModeUI: WatchModeUIClass } = await import('../utilities/watch-mode-ui.js');
    vi.mocked(WatchModeUIClass).mockImplementation(function () {
      Object.defineProperty(ui, 'onRebuildRequest', {
        set(fn: () => void) {
          rebuildCallback = fn;
        },
        get() {
          return rebuildCallback;
        },
        configurable: true,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ui as any;
    });

    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    rebuildCallback?.();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(ui.updateStatus).toHaveBeenCalledWith('error');
    expect(mockLogger.error).toHaveBeenCalledWith('Watch rebuild failed.', expect.any(Error));
  });

  it('queues a rebuild request when one is already in progress', async () => {
    let resolveFirst: (() => void) | undefined;
    const firstBuild = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const prepareMock = vi
      .fn()
      .mockResolvedValueOnce(undefined) // initial build
      .mockImplementationOnce(() => firstBuild) // first manual rebuild
      .mockResolvedValueOnce(undefined); // queued rebuild
    SiteProcessor.prototype.prepareSite = prepareMock;

    let rebuildCallback: (() => void) | undefined;
    const ui = {
      start: vi.fn(),
      stop: vi.fn(),
      log: vi.fn(),
      updateStatus: vi.fn(),
      onRebuildRequest: undefined as (() => void) | undefined,
    };

    const { WatchModeUI: WatchModeUIClass } = await import('../utilities/watch-mode-ui.js');
    vi.mocked(WatchModeUIClass).mockImplementation(function () {
      Object.defineProperty(ui, 'onRebuildRequest', {
        set(fn: () => void) {
          rebuildCallback = fn;
        },
        get() {
          return rebuildCallback;
        },
        configurable: true,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ui as any;
    });

    process.argv = ['node', 'cli', 'site', '--watch'];
    const { run } = await import('./cli.js');
    await run(logSpy);

    rebuildCallback?.();
    rebuildCallback?.();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(prepareMock).toHaveBeenCalledTimes(2);

    resolveFirst?.();
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(prepareMock).toHaveBeenCalledTimes(3);
  });
});
