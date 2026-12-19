import { vi, describe, it, expect, beforeEach, afterAll, type Mock } from 'vitest';

const mockLogger = {
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  log: vi.fn(),
};

vi.mock('./cli-logger.js', () => ({
  CliLogger: vi.fn(function () {
    return mockLogger;
  }),
}));

vi.mock('./mermaid-processor.js', () => ({
  MermaidProcessor: vi.fn(function () {
    return {
      diagramFromMermaidString: vi.fn().mockResolvedValue(undefined),
      generateUniqueMmdFilename: vi.fn().mockResolvedValue('test.svg'),
    };
  }),
}));

import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { SafeFiles } from './safe-files.js';
import { BuildConfig } from '../types/build-config.js';
import { CliLogger } from './cli-logger.js';
import { SiteProcessor } from './site-processor.js';
import { MermaidProcessor } from './mermaid-processor.js';
import { CacheManager } from './cache-manager.js';
import {
  createPasswordProtection,
  decryptContent,
  isEncryptedEnvelope,
} from './password-crypto.js';

describe('SiteProcessor', () => {
  const logSpy = new CliLogger('SiteProcessor.test', 'debug');
  let mermaid: MermaidProcessor;
  let processor: SiteProcessor;
  let safeFiles: SafeFiles;
  let buildConfig: BuildConfig;
  const makeBuildConfig = (): BuildConfig => ({
    rootFolder: 'root',
    distFolder: 'dist',
    embedMermaidDiagrams: true,
    homepageName: 'Home',
    projectName: 'Project',
    dslCli: 'docker',
    workspaceDsl: '',
    pdfCss: '',
    servePort: 4000,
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

  beforeEach(() => {
    buildConfig = makeBuildConfig();
    vi.resetAllMocks();
    vi.clearAllMocks();
    safeFiles = {
      pathExists: vi.fn().mockResolvedValue(true),
      copyFile: vi.fn(),
      readFileAsString: vi
        .fn()
        .mockResolvedValueOnce(JSON.stringify({ version: 1, files: {} }, null, 2))
        .mockResolvedValue('graph TD; A-->B'),
      readDir: vi.fn().mockResolvedValue([]),
      stat: vi.fn().mockResolvedValue(null),
      writeFile: vi.fn(),
      removeFile: vi.fn(),
      ensureDir: vi.fn(),
      emptySubFolder: vi.fn().mockResolvedValue(true),
      generateTree: vi.fn().mockResolvedValue([]),
      getFolderName: vi.fn().mockReturnValue('Folder'),
    } as unknown as SafeFiles;
    mermaid = new MermaidProcessor();
    processor = new SiteProcessor(safeFiles, logSpy, mermaid);
  });

  afterAll(async () => {
    try {
      await fs.rm('./__temp__', { recursive: true, force: true });
    } catch {
      // Ignore errors - directory might not exist
    }
  });

  describe('prepareSite', () => {
    it('validates target folder and initializes site generation', async () => {
      await processor.prepareSite(buildConfig);
      expect(safeFiles.generateTree).toHaveBeenCalled();
      expect(logSpy.log).toHaveBeenCalledTimes(3);
      expect(logSpy.log).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('Building SITE documentation'),
      );
      expect(logSpy.log).toHaveBeenNthCalledWith(2, expect.stringContaining('Parsed 0 folders.'));
      expect(logSpy.log).toHaveBeenNthCalledWith(
        3,
        expect.stringContaining('SITE documentation generated successfully'),
      );
    });

    it('logs error if dist folder is missing or invalid', async () => {
      buildConfig.distFolder = '';
      await processor.prepareSite(buildConfig);
      expect(logSpy.error).toHaveBeenCalledWith(expect.stringContaining('Please run `config`'));
    });

    it('logs error if dist folder cannot be prepared', async () => {
      vi.spyOn(safeFiles, 'emptySubFolder').mockResolvedValueOnce(false);
      buildConfig.distFolder = 'dest';
      await processor.prepareSite(buildConfig, true);
      expect(logSpy.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to empty the target folder'),
      );
    });

    it('correctly adjusts image URLs when generating a website', async () => {
      (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
        {
          dir: 'root/folder',
          name: 'TestPage',
          level: 0,
          mdFiles: [
            {
              name: 'test.md',
              content: '[a link](test.mmd)',
            },
          ],
        },
      ]);

      (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);
      (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('graph TD; A-->B');
      (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
      (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
      (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

      buildConfig.generateWebsite = true;

      await processor.prepareSite(buildConfig);

      // Confirm that the flow handled image generation path special logic
      expect(logSpy.log).toHaveBeenCalledWith(
        expect.stringContaining('SITE documentation generated successfully'),
      );
    });

    it('properly processes markdown links with custom link handler', async () => {
      (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
        {
          dir: 'root/folder',
          name: 'TestPage',
          level: 0,
          mdFiles: [
            {
              name: 'linked.md',
              content: '[Click here](file.txt)',
            },
          ],
        },
      ]);

      (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);
      (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('dummy content');
      (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
      (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
      (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

      await processor.prepareSite(buildConfig);

      // Check that it copied a linked file (triggering copyLinkedFiles), showing link processed
      expect(logSpy.info).toHaveBeenCalledWith(expect.stringContaining('Copied file to'));
    });
  });

  it('properly processes mermaid files when not embedding mermaid blocks', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
      {
        dir: 'root/folder',
        name: 'TestPage',
        level: 0,
        mdFiles: [
          {
            name: 'linked.md',
            content: '# Mermaid\n\n```mermaid\nflowchart LR\n    id\n```\n',
          },
        ],
      },
    ]);

    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('dummy content');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite({ ...buildConfig, embedMermaidDiagrams: false });

    expect(logSpy.info).toHaveBeenCalledWith(
      expect.stringContaining('Converting Mermaid documents in linked.md to linked SVG images ...'),
    );
  });

  it('uses a custom docsify template if provided and valid', async () => {
    // Create a temporary custom template module
    const customTemplatePath = path.resolve('./__temp__/custom-template.js');
    await fs.mkdir(path.dirname(customTemplatePath), { recursive: true });
    const customHtml = '<html><body><h1>Custom Template</h1></body></html>';
    const templateSource = `
      export function docsifyTemplate(options) {
        return \`${customHtml}\`;
      }
    `;
    await fs.writeFile(customTemplatePath, templateSource, 'utf-8');

    // Update config to use the dynamic template
    buildConfig.docsifyTemplate = customTemplatePath;
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);

    const writeFileSpy = vi.spyOn(safeFiles, 'writeFile').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    const indexWrite = writeFileSpy.mock.calls.find((call) => call[0].endsWith('index.html'));

    expect(indexWrite?.[1]).toContain('Custom Template');
    expect(logSpy.error).not.toHaveBeenCalled();
  });

  it('falls back to default template and logs error if custom template import fails', async () => {
    buildConfig.docsifyTemplate = './nonexistent-template.js';
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);

    const writeFileSpy = vi.spyOn(safeFiles, 'writeFile').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    const indexWrite = writeFileSpy.mock.calls.find((call) => call[0].endsWith('index.html'));

    expect(indexWrite?.[1]).toContain('<!DOCTYPE html>');
    expect(logSpy.error).toHaveBeenCalledWith(
      expect.stringContaining('Error loading custom docsify template'),
      expect.anything(),
    );
  });

  it('includes password protection bootstrap in generated HTML when enabled', async () => {
    const material = createPasswordProtection('test-password');
    buildConfig.passwordProtected = true;
    buildConfig.passwordSalt = material.passwordSalt;
    buildConfig.passwordIterations = material.passwordIterations;
    buildConfig.passwordWrapIv = material.passwordWrapIv;
    buildConfig.passwordWrappedDek = material.passwordWrappedDek;
    buildConfig.passwordDek = material.passwordDek;
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);

    const writeFileSpy = vi.spyOn(safeFiles, 'writeFile').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    const indexWrite = writeFileSpy.mock.calls.find((call) => call[0].endsWith('index.html'));

    expect(indexWrite?.[1]).toContain('__C4DSL_PASSWORD_PROTECTION__');
    expect(indexWrite?.[1]).toContain(material.passwordSalt);
    expect(indexWrite?.[1]).toContain('Password required');
    expect(indexWrite?.[1]).not.toContain('sha256.min.js');
    expect(indexWrite?.[1]).not.toContain('AUTH_HASH');
    expect(indexWrite?.[1]).not.toContain(buildConfig.passwordDek);
  });

  it('does not include password protection bootstrap when disabled', async () => {
    buildConfig.passwordProtected = false;
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);

    const writeFileSpy = vi.spyOn(safeFiles, 'writeFile').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    const indexWrite = writeFileSpy.mock.calls.find((call) => call[0].endsWith('index.html'));

    expect(indexWrite?.[1]).not.toContain('__C4DSL_PASSWORD_PROTECTION__');
    expect(indexWrite?.[1]).not.toContain('Password required');
  });

  it('encrypts markdown and sidebar content when password protection is enabled', async () => {
    const material = createPasswordProtection('test-password');
    buildConfig.passwordProtected = true;
    buildConfig.passwordSalt = material.passwordSalt;
    buildConfig.passwordIterations = material.passwordIterations;
    buildConfig.passwordWrapIv = material.passwordWrapIv;
    buildConfig.passwordWrappedDek = material.passwordWrappedDek;
    buildConfig.passwordDek = material.passwordDek;

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
      {
        dir: 'root/folder',
        name: 'TestPage',
        level: 0,
        mdFiles: [
          {
            name: 'test.md',
            content: 'Secret architecture decision',
          },
        ],
      },
    ]);

    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue(
      'Secret architecture decision',
    );
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite(buildConfig);

    const mdWrite = (safeFiles.writeFile as Mock).mock.calls.find((call: [string, string]) =>
      String(call[0]).endsWith('TestPage.md'),
    );
    const sidebarWrite = (safeFiles.writeFile as Mock).mock.calls.find((call: [string, string]) =>
      String(call[0]).endsWith('_sidebar.md'),
    );

    expect(mdWrite).toBeDefined();
    expect(sidebarWrite).toBeDefined();
    expect(String(mdWrite?.[1])).not.toContain('Secret architecture decision');
    expect(String(sidebarWrite?.[1])).not.toContain('TestPage');
    expect(isEncryptedEnvelope(String(mdWrite?.[1]))).toBe(true);
    expect(isEncryptedEnvelope(String(sidebarWrite?.[1]))).toBe(true);
    expect(decryptContent(String(mdWrite?.[1]), material.passwordDek)).toContain(
      'Secret architecture decision',
    );
    expect(decryptContent(String(sidebarWrite?.[1]), material.passwordDek)).toContain('TestPage');
  });

  it('falls back to default template and logs warning if custom template is missing export', async () => {
    // Create invalid module without expected export
    const invalidTemplatePath = path.resolve('./__temp__/invalid-template.js');
    await fs.mkdir(path.dirname(invalidTemplatePath), { recursive: true });
    await fs.writeFile(invalidTemplatePath, 'export const notTemplate = 123;', 'utf-8');

    buildConfig.docsifyTemplate = invalidTemplatePath;
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);

    const writeFileSpy = vi.spyOn(safeFiles, 'writeFile').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    const indexWrite = writeFileSpy.mock.calls.find((call) => call[0].endsWith('index.html'));

    expect(indexWrite?.[1]).toContain('<!DOCTYPE html>');
    expect(logSpy.warn).toHaveBeenCalledWith(expect.stringContaining('does not export a valid'));
  });

  it('skips processing if only .mmd files are present and unchanged', async () => {
    const mmdFile = {
      name: 'diagram.mmd',
      content: 'graph TD; A-->B',
    };

    const treeItem = {
      dir: 'root/diagrams',
      name: 'Diagrams',
      level: 0,
      mdFiles: [],
      mmdFiles: [mmdFile],
    };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([treeItem]);

    const hasChangedSpy = vi.spyOn(processor['cache'], 'hasChanged').mockResolvedValue(false);

    await processor.prepareSite(buildConfig);

    expect(hasChangedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mmdFile.name));
    expect(logSpy.info).toHaveBeenCalledWith(
      expect.stringContaining('Skipping unchanged item: Diagrams'),
    );
  });

  it('marks .mmd files as processed if changed', async () => {
    const mmdFile = {
      name: 'diagram.mmd',
      content: 'graph TD; A-->B',
    };

    const treeItem = {
      dir: 'root/diagrams',
      name: 'Diagrams',
      level: 0,
      mdFiles: [],
      mmdFiles: [mmdFile],
    };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([treeItem]);

    const hasChangedSpy = vi.spyOn(processor['cache'], 'hasChanged').mockResolvedValue(true);

    const markProcessedSpy = vi.spyOn(processor['cache'], 'markProcessed').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    expect(hasChangedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mmdFile.name));
    expect(markProcessedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mmdFile.name));
  });

  it('skips processing if only .md files are present and unchanged', async () => {
    const mdFile = {
      name: 'page.md',
      content: '# Page',
    };

    const treeItem = {
      dir: 'root/docs',
      name: 'Docs',
      level: 0,
      mdFiles: [mdFile],
      mmdFiles: [],
    };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([treeItem]);

    const hasChangedSpy = vi.spyOn(processor['cache'], 'hasChanged').mockResolvedValue(false);

    await processor.prepareSite(buildConfig);

    expect(hasChangedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mdFile.name));
    expect(logSpy.info).toHaveBeenCalledWith(
      expect.stringContaining('Skipping unchanged item: Docs'),
    );
  });

  it('marks .md files as processed if changed', async () => {
    const mdFile = {
      name: 'page.md',
      content: '# Page',
    };

    const treeItem = {
      dir: 'root/docs',
      name: 'Docs',
      level: 0,
      mdFiles: [mdFile],
      mmdFiles: [],
    };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([treeItem]);
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    const hasChangedSpy = vi.spyOn(processor['cache'], 'hasChanged').mockResolvedValue(true);
    const markProcessedSpy = vi.spyOn(processor['cache'], 'markProcessed').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    expect(hasChangedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mdFile.name));
    expect(markProcessedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mdFile.name));
  });

  it('marks an item as processed when it has no mdFiles array', async () => {
    const mmdFile = {
      name: 'diagram.mmd',
      content: 'graph TD; A-->B',
    };

    const treeItem = {
      dir: 'root/diagrams',
      name: 'Diagrams',
      level: 0,
      mmdFiles: [mmdFile],
    };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([treeItem]);

    vi.spyOn(processor['cache'], 'hasChanged').mockResolvedValue(true);
    const markProcessedSpy = vi.spyOn(processor['cache'], 'markProcessed').mockResolvedValue();

    await processor.prepareSite(buildConfig);

    expect(markProcessedSpy).toHaveBeenCalledWith(path.join(treeItem.dir, mmdFile.name));
  });

  it('copies the webTheme, if a local file, to the dist folder', async () => {
    await processor.prepareSite({ ...buildConfig, webTheme: 'theme.css' });
    expect(safeFiles.copyFile).toHaveBeenCalled();
  });

  it('logs an error if the webTheme, as a local file, does not exist', async () => {
    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(false);
    await processor.prepareSite({ ...buildConfig, webTheme: 'theme.css' });

    expect(logSpy.error).toHaveBeenCalledWith(
      expect.stringContaining('Could not find docsufy theme (CSS) file at'),
    );
  });

  it('copies logo to dist when configured', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);

    await processor.prepareSite({ ...buildConfig, logo: '_resources/logo.png' });

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, '_resources/logo.png'),
      path.join(buildConfig.distFolder, '_resources/logo.png'),
    );
  });

  it('warns when configured logo is not found', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(false);

    await processor.prepareSite({ ...buildConfig, logo: '_resources/logo.png' });

    expect(logSpy.warn).toHaveBeenCalledWith(expect.stringContaining('Logo file not found at'));
  });

  it('uses home.md for docsify homepage when homepageName is empty', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);

    const writeFileSpy = vi.spyOn(safeFiles, 'writeFile').mockResolvedValue();

    await processor.prepareSite({ ...buildConfig, homepageName: ' ' });

    const indexWrite = writeFileSpy.mock.calls.find((call) => call[0].endsWith('index.html'));
    expect(indexWrite?.[1]).toContain('"homepage": "home.md"');
  });

  it('delegates clearCache to the internal cache manager', async () => {
    const clearCacheSpy = vi
      .spyOn((processor as unknown as { cache: CacheManager }).cache, 'clearCache')
      .mockResolvedValue();

    await processor.clearCache();

    expect(clearCacheSpy).toHaveBeenCalled();
  });

  it('clears cache when prepareSite is called with cleanBeforeBuild=true', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    const clearCacheSpy = vi
      .spyOn((processor as unknown as { cache: CacheManager }).cache, 'clearCache')
      .mockResolvedValue();

    await processor.prepareSite(buildConfig, true);

    expect(clearCacheSpy).toHaveBeenCalled();
  });

  it('does not clear cache when prepareSite is called with cleanBeforeBuild=false', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    const clearCacheSpy = vi
      .spyOn((processor as unknown as { cache: CacheManager }).cache, 'clearCache')
      .mockResolvedValue();

    await processor.prepareSite(buildConfig, false);

    expect(clearCacheSpy).not.toHaveBeenCalled();
  });

  it('generates OpenAPI page and sidebar link when openapi spec is found', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['api.yml', 'readme.md']);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('openapi: 3.0.0\ninfo:');

    await processor.prepareSite(buildConfig, false);

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, 'api.yml'),
      path.join(buildConfig.distFolder, 'api.yml'),
    );
    expect(safeFiles.writeFile).toHaveBeenCalledWith(
      path.join(buildConfig.distFolder, 'openapi.html'),
      expect.stringContaining('swagger-ui'),
    );

    const sidebarWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      call[0].endsWith('_sidebar.md'),
    );
    expect(sidebarWrite?.[1]).toContain("* [OpenAPI](openapi.html ':ignore')");
  });

  it('warns and writes plaintext when password protection is enabled but no key is available', async () => {
    buildConfig.passwordProtected = true;
    buildConfig.passwordDek = '';
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
      {
        dir: 'root/folder',
        name: 'TestPage',
        level: 0,
        mdFiles: [
          {
            name: 'test.md',
            content: 'Plain content',
          },
        ],
      },
    ]);

    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('Plain content');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite(buildConfig);

    const mdWrite = (safeFiles.writeFile as Mock).mock.calls.find((call: [string, string]) =>
      String(call[0]).endsWith('TestPage.md'),
    );
    expect(String(mdWrite?.[1])).toContain('Plain content');
    expect(isEncryptedEnvelope(String(mdWrite?.[1]))).toBe(false);
    expect(logSpy.warn).toHaveBeenCalledWith(
      expect.stringContaining('no encryption key is available'),
    );
  });

  it('falls back to copying OpenAPI spec when it cannot be read during encrypted build', async () => {
    const material = createPasswordProtection('test-password');
    buildConfig.passwordProtected = true;
    buildConfig.passwordSalt = material.passwordSalt;
    buildConfig.passwordIterations = material.passwordIterations;
    buildConfig.passwordWrapIv = material.passwordWrapIv;
    buildConfig.passwordWrappedDek = material.passwordWrappedDek;
    buildConfig.passwordDek = material.passwordDek;

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['api.yml']);
    let apiReads = 0;
    (safeFiles.readFileAsString as unknown as Mock).mockImplementation(async (p: string) => {
      if (String(p).endsWith('api.yml')) {
        apiReads += 1;
        return apiReads === 1 ? 'openapi: 3.0.0\ninfo:\n  title: Secret API' : null;
      }
      return JSON.stringify({ version: 1, files: {} }, null, 2);
    });

    await processor.prepareSite(buildConfig, false);

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, 'api.yml'),
      path.join(buildConfig.distFolder, 'api.yml'),
    );
    expect(logSpy.warn).toHaveBeenCalledWith(
      expect.stringContaining('could not be read for encryption'),
    );
  });

  it('encrypts OpenAPI spec and adds decrypt bootstrap when password protection is enabled', async () => {
    const material = createPasswordProtection('test-password');
    buildConfig.passwordProtected = true;
    buildConfig.passwordSalt = material.passwordSalt;
    buildConfig.passwordIterations = material.passwordIterations;
    buildConfig.passwordWrapIv = material.passwordWrapIv;
    buildConfig.passwordWrappedDek = material.passwordWrappedDek;
    buildConfig.passwordDek = material.passwordDek;

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['api.yml']);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue(
      'openapi: 3.0.0\ninfo:\n  title: Secret API',
    );

    await processor.prepareSite(buildConfig, false);

    expect(safeFiles.copyFile).not.toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, 'api.yml'),
      path.join(buildConfig.distFolder, 'api.yml'),
    );

    const specWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find(
      (call: [string, string]) => String(call[0]).endsWith('api.yml'),
    );
    const htmlWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find(
      (call: [string, string]) => String(call[0]).endsWith('openapi.html'),
    );

    expect(specWrite).toBeDefined();
    expect(String(specWrite?.[1])).not.toContain('Secret API');
    expect(isEncryptedEnvelope(String(specWrite?.[1]))).toBe(true);
    expect(decryptContent(String(specWrite?.[1]), material.passwordDek)).toContain('Secret API');

    expect(String(htmlWrite?.[1])).toContain('__C4DSL_PASSWORD_PROTECTION__');
    expect(String(htmlWrite?.[1])).toContain('__C4DSL_LOAD_PROTECTED_SITE__');
  });

  it('ignores non-OpenAPI YAML files and does not generate OpenAPI page', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['config.yml']);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('database: localhost');

    await processor.prepareSite(buildConfig, false);

    expect(safeFiles.copyFile).not.toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, 'config.yml'),
      expect.anything(),
    );
    expect(safeFiles.writeFile).not.toHaveBeenCalledWith(
      path.join(buildConfig.distFolder, 'openapi.html'),
      expect.anything(),
    );

    const sidebarWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      call[0].endsWith('_sidebar.md'),
    );
    expect(sidebarWrite?.[1]).not.toContain('OpenAPI');
  });

  it('skips spec files whose content cannot be read', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['api.yml']);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue(null);

    await processor.prepareSite(buildConfig, false);

    expect(safeFiles.copyFile).not.toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, 'api.yml'),
      expect.anything(),
    );
    expect(safeFiles.writeFile).not.toHaveBeenCalledWith(
      path.join(buildConfig.distFolder, 'openapi.html'),
      expect.anything(),
    );
  });

  it('finds swagger format spec files', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['legacy.yaml']);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('swagger: "2.0"\ninfo:');

    await processor.prepareSite(buildConfig, false);

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(buildConfig.rootFolder, 'legacy.yaml'),
      path.join(buildConfig.distFolder, 'legacy.yaml'),
    );
    expect(safeFiles.writeFile).toHaveBeenCalledWith(
      path.join(buildConfig.distFolder, 'openapi.html'),
      expect.stringContaining('./legacy.yaml'),
    );
  });

  it('detects a spec preceded by blank lines and comments', async () => {
    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };
    const apiFolder = path.join(config.rootFolder, 'API');

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockImplementation(async (dir: string) =>
      dir === apiFolder ? ['openapi.yaml'] : ['README.md', 'API'],
    );
    (safeFiles.stat as unknown as Mock).mockResolvedValue({ isDirectory: () => true });
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue(
      '\n  # Generated by a tool\n# Another comment\nopenapi: 3.0.0\ninfo:\n',
    );

    await processor.prepareSite(config, false);

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(apiFolder, 'openapi.yaml'),
      path.join(config.distFolder, 'openapi.yaml'),
    );
    expect(safeFiles.writeFile).toHaveBeenCalledWith(
      path.join(config.distFolder, 'openapi.html'),
      expect.stringContaining('./openapi.yaml'),
    );
  });

  it('ignores YAML files containing only blank lines and comments', async () => {
    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['config.yml']);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue(
      '# Nothing to see here\n\n  # Still nothing\n',
    );

    await processor.prepareSite(config, false);

    expect(safeFiles.copyFile).not.toHaveBeenCalled();
    expect(safeFiles.writeFile).not.toHaveBeenCalledWith(
      path.join(config.distFolder, 'openapi.html'),
      expect.anything(),
    );
  });

  it('finds an OpenAPI spec in a case-insensitive API folder', async () => {
    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };
    const apiFolder = path.join(config.rootFolder, 'aPi');

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockImplementation(async (dir: string) =>
      dir === apiFolder ? ['openapi.yaml'] : ['README.md', 'aPi'],
    );
    (safeFiles.stat as unknown as Mock).mockResolvedValue({ isDirectory: () => true });
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('openapi: 3.0.0\ninfo:');

    await processor.prepareSite(config, false);

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(apiFolder, 'openapi.yaml'),
      path.join(config.distFolder, 'openapi.yaml'),
    );
    expect(safeFiles.writeFile).toHaveBeenCalledWith(
      path.join(config.distFolder, 'openapi.html'),
      expect.stringContaining('./openapi.yaml'),
    );
  });

  it('prefers a spec in the root folder over one in the API folder', async () => {
    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };
    const apiFolder = path.join(config.rootFolder, 'API');

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockImplementation(async (dir: string) =>
      dir === apiFolder ? ['openapi.yml'] : ['api.yml', 'API'],
    );
    (safeFiles.stat as unknown as Mock).mockResolvedValue({ isDirectory: () => true });
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('openapi: 3.0.0\ninfo:');

    await processor.prepareSite(config, false);

    expect(safeFiles.copyFile).toHaveBeenCalledWith(
      path.join(config.rootFolder, 'api.yml'),
      path.join(config.distFolder, 'api.yml'),
    );
    expect(safeFiles.copyFile).not.toHaveBeenCalledWith(
      path.join(apiFolder, 'openapi.yml'),
      expect.anything(),
    );
    expect(safeFiles.writeFile).toHaveBeenCalledWith(
      path.join(config.distFolder, 'openapi.html'),
      expect.stringContaining('./api.yml'),
    );
  });

  it('ignores an API folder with no OpenAPI spec', async () => {
    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };
    const apiFolder = path.join(config.rootFolder, 'API');

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockImplementation(async (dir: string) =>
      dir === apiFolder ? ['notes.yml'] : ['README.md', 'API'],
    );
    (safeFiles.stat as unknown as Mock).mockResolvedValue({ isDirectory: () => true });
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('database: localhost');

    await processor.prepareSite(config, false);

    expect(safeFiles.copyFile).not.toHaveBeenCalled();
    expect(safeFiles.writeFile).not.toHaveBeenCalledWith(
      path.join(config.distFolder, 'openapi.html'),
      expect.anything(),
    );
    const sidebarWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      call[0].endsWith('_sidebar.md'),
    );
    expect(sidebarWrite?.[1]).not.toContain('OpenAPI');
  });

  it('ignores API entries that are not directories', async () => {
    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([]);
    (safeFiles.readDir as unknown as Mock).mockResolvedValue(['API', 'api']);
    (safeFiles.stat as unknown as Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ isDirectory: () => false });
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('openapi: 3.0.0\ninfo:');

    await processor.prepareSite(config, false);

    expect(safeFiles.readDir).not.toHaveBeenCalledWith(path.join(config.rootFolder, 'API'));
    expect(safeFiles.copyFile).not.toHaveBeenCalled();
  });

  it('generates sidebar with proper indentation for subfolders', async () => {
    const mockTree = [
      {
        dir: 'root',
        name: 'Home',
        level: 0,
        parent: null,
        mdFiles: [{ name: 'Overview.md', content: '# Overview' }],
        mmdFiles: [{ name: 'diagram.mmd', content: 'graph TD; A-->B;' }],
        descendants: [],
      },
      {
        dir: 'root/folder1',
        name: 'folder1',
        level: 1,
        parent: 'root',
        mdFiles: [{ name: 'folder1.md', content: '# Folder 1' }],
        mmdFiles: [],
        descendants: [],
      },
      {
        dir: 'root/folder2',
        name: 'folder2',
        level: 1,
        parent: 'root',
        mdFiles: [{ name: 'folder2.md', content: '# Folder 2' }],
        mmdFiles: [],
        descendants: [],
      },
      {
        dir: 'root/folder1/subfolder',
        name: 'subfolder',
        level: 2,
        parent: 'root/folder1',
        mdFiles: [{ name: 'subfolder.md', content: '# Subfolder' }],
        mmdFiles: [],
        descendants: [],
      },
    ];

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue(mockTree);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('# Content');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite(buildConfig, false);

    // Check that sidebar was written with correct structure
    const sidebarWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      call[0].endsWith('_sidebar.md'),
    );
    expect(sidebarWrite).toBeDefined();

    const sidebarContent = sidebarWrite![1];

    // The root folder is emitted as one homepage page, not as raw source files
    expect(sidebarContent).toContain('* [Home](Home.md)');
    expect(sidebarContent).not.toContain('Overview.md');
    expect(sidebarContent).not.toContain('diagram.mmd');

    // Level 1 folders should have 4 spaces indentation (but no indentation in actual output)
    expect(sidebarContent).toContain('* [folder1](folder1/folder1.md)');
    expect(sidebarContent).toContain('* [folder2](folder2/folder2.md)');

    // Level 2 subfolder should have 4 spaces indentation (level - 1 = 1)
    expect(sidebarContent).toContain('    * [subfolder](folder1/subfolder/subfolder.md)');

    // Check the order: homepage first, then folders
    const lines = sidebarContent.split('\n').filter((line: string) => line.trim());
    expect(lines[0]).toBe('* [Home](Home.md)');
    expect(lines[1]).toBe('* [folder1](folder1/folder1.md)');
    expect(lines[2]).toBe('* [folder2](folder2/folder2.md)');
  });

  it('links the sidebar homepage to the generated page when source filename case differs', async () => {
    const mockTree = [
      {
        dir: 'root',
        name: 'Overview',
        level: 0,
        parent: null,
        mdFiles: [{ name: 'overview.md', content: '# Overview' }],
        mmdFiles: [],
        descendants: [],
      },
    ];

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue(mockTree);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('# Overview');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite({ ...buildConfig, homepageName: 'Overview' }, false);

    const writeCalls = (safeFiles.writeFile as unknown as Mock).mock.calls;
    const sidebarWrite = writeCalls.find((call) => call[0].endsWith('_sidebar.md'));
    const indexWrite = writeCalls.find((call) => call[0].endsWith('index.html'));
    const overviewWrite = writeCalls.find((call) => call[0].endsWith(path.join('Overview.md')));

    expect(overviewWrite?.[1]).toContain('# Overview');
    expect(indexWrite?.[1]).toContain('"homepage": "Overview.md"');
    expect(sidebarWrite?.[1]).toContain('* [Overview](Overview.md)');
    expect(sidebarWrite?.[1]).not.toContain('](overview.md)');
  });

  it('preserves an existing extension in generated page filenames', async () => {
    const mockTree = [
      {
        dir: 'root',
        name: 'Overview.md',
        level: 0,
        parent: null,
        mdFiles: [{ name: 'overview.md', content: '# Overview' }],
        mmdFiles: [],
        descendants: [],
      },
      {
        dir: 'root/api.v2',
        name: 'api.v2',
        level: 1,
        parent: 'root',
        mdFiles: [{ name: 'api.md', content: '# API' }],
        mmdFiles: [],
        descendants: [],
      },
    ];

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue(mockTree);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('# Content');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    const config = { ...buildConfig, distFolder: 'dist', docsifyTemplate: '' };
    await processor.prepareSite(config, false);

    const writeCalls = (safeFiles.writeFile as unknown as Mock).mock.calls;
    const pagePaths = writeCalls.map((call) => call[0]);
    expect(
      pagePaths.some((p: string) => p.endsWith(path.join(config.distFolder, 'Overview.md'))),
    ).toBe(true);
    expect(
      pagePaths.some((p: string) => p.endsWith(path.join(config.distFolder, 'api.v2', 'api.v2'))),
    ).toBe(true);
    expect(pagePaths.some((p: string) => p.endsWith('Overview.md.md'))).toBe(false);
    expect(pagePaths.some((p: string) => p.endsWith(path.join('api.v2', 'api.v2.md')))).toBe(false);

    const sidebarWrite = writeCalls.find((call) => call[0].endsWith('_sidebar.md'));
    expect(sidebarWrite?.[1]).toContain('* [Overview.md](Overview.md)');
    expect(sidebarWrite?.[1]).toContain('* [api.v2](api.v2/api.v2)');
  });

  it('rewrites linked image paths relative to the generated nested page, not the dist root', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
      {
        dir: 'root/sub',
        name: 'SubPage',
        level: 1,
        parent: 'root',
        mdFiles: [
          {
            name: 'sub.md',
            content: '![Diagram](../images/pic.png)',
          },
        ],
        mmdFiles: [],
        descendants: [],
      },
    ]);

    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(true);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('# Content');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite({ ...buildConfig, generateWebsite: true, distFolder: 'dist' });

    const pageWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      String(call[0]).endsWith(path.join('dist', 'sub', 'SubPage.md')),
    );
    expect(pageWrite).toBeDefined();
    expect(String(pageWrite?.[1])).toContain('](../images/pic.png)');
    expect(String(pageWrite?.[1])).not.toContain('](images/pic.png)');
  });

  it('persists the cache after a successful build', async () => {
    (safeFiles.generateTree as unknown as Mock).mockResolvedValue([
      {
        dir: 'root',
        name: 'Home',
        level: 0,
        parent: null,
        mdFiles: [{ name: 'Home.md', content: '# Home' }],
        mmdFiles: [],
        descendants: [],
      },
    ]);
    (safeFiles.pathExists as unknown as Mock).mockResolvedValue(false);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('# Home');
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite(buildConfig, false);

    const cacheWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      String(call[0]).endsWith('.c4dslbuilder.cache.json'),
    );
    expect(cacheWrite).toBeDefined();
  });

  it('handles null mdFiles and mmdFiles in root branch', async () => {
    const mockTree = [
      {
        dir: 'root',
        name: 'home',
        level: 0,
        parent: null,
        mdFiles: null, // Test null case
        mmdFiles: null, // Test null case
        descendants: [],
      },
      {
        dir: 'root/folder1',
        name: 'folder1',
        level: 1,
        parent: 'root',
        mdFiles: [{ name: 'folder1.md', content: '# Folder 1' }],
        mmdFiles: [],
        descendants: [],
      },
    ];

    (safeFiles.generateTree as unknown as Mock).mockResolvedValue(mockTree);
    (safeFiles.readFileAsString as unknown as Mock).mockResolvedValue('# Content');
    (safeFiles.copyFile as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.ensureDir as unknown as Mock).mockResolvedValue(undefined);
    (safeFiles.writeFile as unknown as Mock).mockResolvedValue(undefined);

    await processor.prepareSite(buildConfig, false);

    // Check that sidebar was written without errors
    const sidebarWrite = (safeFiles.writeFile as unknown as Mock).mock.calls.find((call) =>
      call[0].endsWith('_sidebar.md'),
    );
    expect(sidebarWrite).toBeDefined();

    const sidebarContent = sidebarWrite![1];

    // Should only contain the folder, no root files
    expect(sidebarContent).toContain('* [folder1](folder1/folder1.md)');
    expect(sidebarContent).not.toContain('Overview.md');
    expect(sidebarContent).not.toContain('diagram.mmd');
  });

  it('writes non-markdown links that resolve relative to index.html at the site root', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'site-processor-it-'));
    const previousCwd = process.cwd();
    const server = http.createServer();

    try {
      process.chdir(tmpDir);

      const srcDir = path.join(tmpDir, 'src');
      const sectionDir = path.join(srcDir, 'Section A');
      const distDir = path.join(tmpDir, 'docs');
      await fs.mkdir(sectionDir, { recursive: true });
      await fs.writeFile(
        path.join(sectionDir, 'page.md'),
        '[Open the swatch page](<staq-design-tokens.html>)',
      );
      await fs.writeFile(
        path.join(sectionDir, 'staq-design-tokens.html'),
        '<!DOCTYPE html><html>swatches</html>',
      );

      const realProcessor = new SiteProcessor(new SafeFiles(logSpy), logSpy, mermaid);
      await realProcessor.prepareSite(
        {
          ...buildConfig,
          rootFolder: srcDir,
          distFolder: distDir,
          embedMermaidDiagrams: false,
          generateWebsite: true,
        },
        false,
      );

      const pageOutput = await fs.readFile(path.join(distDir, 'Section A', 'Section A.md'), 'utf8');
      const rewritten = pageOutput.match(/\[Open the swatch page\]\((\S+) ':ignore'\)/);
      expect(rewritten?.[1]).toBe('Section%20A/staq-design-tokens.html');

      server.on('request', (req, res) => {
        const requestPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
        const filePath = path.join(distDir, requestPath);
        fs.readFile(filePath)
          .then((data) => {
            res.writeHead(200);
            res.end(data);
          })
          .catch(() => {
            res.writeHead(404);
            res.end();
          });
      });
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const { port } = server.address() as AddressInfo;

      const response = await fetch(
        `http://127.0.0.1:${port}${rewritten?.[1].startsWith('/') ? '' : '/'}${rewritten?.[1]}`,
      );
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('swatches');
    } finally {
      server.close();
      process.chdir(previousCwd);
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
