import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import type { Root } from 'mdast';
import { ProcessorBase, OutputType } from './processor-base.js';
import type { BuildConfig } from '../types/build-config.js';
import type { TreeItem } from '../types/tree-item.js';
import type { SafeFiles } from './safe-files.js';
import type { CliLogger } from './cli-logger.js';
import type { MermaidProcessor } from './mermaid-processor.js';

const makeConfig = (overrides: Partial<BuildConfig> = {}): BuildConfig => ({
  projectName: 'Demo Project',
  homepageName: 'Home',
  rootFolder: '/repo/docs',
  distFolder: '/repo/dist',
  embedMermaidDiagrams: false,
  dslCli: 'docker',
  workspaceDsl: 'workspace.dsl',
  pdfCss: '_resources/pdf.css',
  servePort: 3000,
  repoName: '',
  webTheme: '',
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
  ...overrides,
});

const makeDeps = () => {
  const safeFiles = {
    pathExists: vi.fn(async () => true),
    readFileAsString: vi.fn(async () => 'graph TD; A-->B;'),
    copyFile: vi.fn(async () => undefined),
    emptySubFolder: vi.fn(async () => true),
    generateTree: vi.fn(async () => []),
    getFolderName: vi.fn(() => 'Home'),
  };
  const logger = {
    log: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
  const mermaid = {
    generateUniqueMmdFilename: vi.fn(async () => 'diagram-1.svg'),
    diagramFromMermaidString: vi.fn(async () => undefined),
  };
  return { safeFiles, logger, mermaid };
};

describe('ProcessorBase', () => {
  let deps: ReturnType<typeof makeDeps>;
  let base: ProcessorBase;

  beforeEach(() => {
    deps = makeDeps();
    base = new ProcessorBase(
      deps.safeFiles as unknown as SafeFiles,
      deps.logger as unknown as CliLogger,
      deps.mermaid as unknown as MermaidProcessor,
    );
  });

  it('prepareOutputFolder returns false when dist folder is missing', async () => {
    const ok = await base.prepareOutputFolder(OutputType.md, makeConfig({ distFolder: '' }));
    expect(ok).toBe(false);
    expect(deps.logger.error).toHaveBeenCalledWith(
      'Please run `config` before attempting to run `md`.',
    );
  });

  it('prepareOutputFolder empties folder and copies local web theme', async () => {
    const config = makeConfig({ webTheme: 'theme.css' });

    const ok = await base.prepareOutputFolder(OutputType.site, config, true);

    expect(ok).toBe(true);
    expect(deps.safeFiles.emptySubFolder).toHaveBeenCalledWith(path.join('/repo/dist'));
    expect(deps.safeFiles.pathExists).toHaveBeenCalledWith(path.resolve('/repo/docs', 'theme.css'));
    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs', 'theme.css'),
      path.resolve('/repo/dist', 'theme.css'),
    );
    expect(deps.logger.log).toHaveBeenCalled();
  });

  it('prepareOutputFolder returns false when local web theme is missing', async () => {
    deps.safeFiles.pathExists.mockResolvedValue(false);
    const config = makeConfig({ webTheme: 'theme.css' });

    const ok = await base.prepareOutputFolder(OutputType.site, config, false);

    expect(ok).toBe(false);
    expect(deps.logger.error).toHaveBeenCalledWith(
      `Could not find docsufy theme (CSS) file at ${path.resolve('/repo/docs', 'theme.css')}`,
    );
  });

  it('copyLinkedFiles copies assets and rewrites nested-site links relative to the site root', async () => {
    const config = makeConfig({ generateWebsite: true });
    const md = [
      '# Title',
      '',
      '![Logo](images/logo.png)',
      '',
      '[Readme](readme.md)',
      '',
      '[Spec](files/spec.pdf)',
    ].join('\n');

    const result = await base.prepareMarkdownContent(md, 'index.md', '/repo/docs/nested', config);

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs/nested/images/logo.png'),
      path.resolve('/repo/dist/nested/images/logo.png'),
    );
    expect(result).toContain('![Logo](images/logo.png)');
    expect(result).toContain('[Readme](readme.md)');
    expect(result).toContain("[Spec](nested/files/spec.pdf ':ignore')");
  });

  it('rewrites copied non-markdown links relative to the site root on section pages', async () => {
    const config = makeConfig({ generateWebsite: true });

    const result = await base.prepareMarkdownContent(
      '[Open the swatch page](<staq-design-tokens.html>)',
      'page.md',
      '/repo/docs/Section A',
      config,
    );

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs/Section A/staq-design-tokens.html'),
      path.resolve('/repo/dist/Section A/staq-design-tokens.html'),
    );
    expect(result).toContain(
      "[Open the swatch page](Section%20A/staq-design-tokens.html ':ignore')",
    );
  });

  it('rewrites copied non-markdown links relative to the site root on the homepage', async () => {
    const config = makeConfig({ generateWebsite: true });

    const result = await base.prepareMarkdownContent(
      '[Open the swatch page](<Section A/staq-design-tokens.html>)',
      'overview.md',
      '/repo/docs',
      config,
    );

    expect(result).toContain(
      "[Open the swatch page](Section%20A/staq-design-tokens.html ':ignore')",
    );
  });

  it('keeps markdown links page-relative on section pages', async () => {
    const config = makeConfig({ generateWebsite: true });

    const result = await base.prepareMarkdownContent(
      '[Other](other.md)',
      'page.md',
      '/repo/docs/Section A',
      config,
    );

    expect(result).toContain('[Other](other.md)');
    expect(result).not.toContain('Section%20A/other.md');
  });

  it('rewrites copied non-markdown links relative to dist for single-file builds', async () => {
    const config = makeConfig({ generateWebsite: false });

    const result = await base.prepareMarkdownContent(
      '[Spec](files/spec.pdf)',
      'index.md',
      '/repo/docs/nested',
      config,
    );

    expect(result).toContain("[Spec](nested/files/spec.pdf ':ignore')");
  });

  it('finds and copies percent-encoded link paths', async () => {
    const config = makeConfig({ generateWebsite: true });

    const result = await base.prepareMarkdownContent(
      '[Swatches](Design%20tokens/staq-design-tokens.html)',
      'overview.md',
      '/repo/docs',
      config,
    );

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs/Design tokens/staq-design-tokens.html'),
      path.resolve('/repo/dist/Design tokens/staq-design-tokens.html'),
    );
    expect(result).toContain("[Swatches](Design%20tokens/staq-design-tokens.html ':ignore')");
  });

  it('finds and copies angle-bracketed link paths containing spaces', async () => {
    const config = makeConfig({ generateWebsite: true });

    const result = await base.prepareMarkdownContent(
      '[Swatches](<Design tokens/staq-design-tokens.html>)',
      'overview.md',
      '/repo/docs',
      config,
    );

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs/Design tokens/staq-design-tokens.html'),
      path.resolve('/repo/dist/Design tokens/staq-design-tokens.html'),
    );
    expect(result).toContain("[Swatches](Design%20tokens/staq-design-tokens.html ':ignore')");
  });

  it('copies a linked file but keeps its fragment in the rewritten link', async () => {
    const config = makeConfig({ generateWebsite: true });

    const result = await base.prepareMarkdownContent(
      '[Doc](file.html#part)',
      'overview.md',
      '/repo/docs',
      config,
    );

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs/file.html'),
      path.resolve('/repo/dist/file.html'),
    );
    expect(result).toContain("[Doc](file.html#part ':ignore')");
  });

  it('warns once and does not crash when a link URL cannot be decoded', async () => {
    const result = await base.prepareMarkdownContent(
      '[Bad](100%.html)',
      'overview.md',
      '/repo/docs',
      makeConfig(),
    );

    expect(deps.logger.warn).toHaveBeenCalledTimes(1);
    expect(deps.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('Could not decode link URL'),
    );
    expect(result).toContain('[Bad](');
  });

  it.each([
    'mailto:a@b.c',
    'tel:+27123456789',
    '#heading',
    '//cdn.example.com/x.js',
    'data:image/png;base64,AAAA',
    'https://example.com/file.pdf',
  ])('ignores non-local link %s', async (url: string) => {
    const result = await base.prepareMarkdownContent(
      `[x](${url})`,
      'index.md',
      '/repo/docs',
      makeConfig(),
    );

    expect(deps.safeFiles.copyFile).not.toHaveBeenCalled();
    expect(deps.logger.warn).not.toHaveBeenCalled();
    expect(result).toContain(`[x](${url})`);
  });

  it.each(['httpd-notes.html', './file.html'])('treats %s as a local path', async (url: string) => {
    await base.prepareMarkdownContent(`[x](${url})`, 'index.md', '/repo/docs', makeConfig());

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs', url),
      path.resolve('/repo/dist', url),
    );
  });

  it('treats parent-relative paths as local', async () => {
    const result = await base.prepareMarkdownContent(
      '[x](../Folder/file.pdf)',
      'page.md',
      '/repo/docs/Section',
      makeConfig({ generateWebsite: true }),
    );

    expect(deps.safeFiles.copyFile).toHaveBeenCalledWith(
      path.resolve('/repo/docs/Folder/file.pdf'),
      path.resolve('/repo/dist/Folder/file.pdf'),
    );
    expect(result).toContain("[x](Folder/file.pdf ':ignore')");
  });

  it('copyLinkedFiles warns and leaves link when source file is missing', async () => {
    deps.safeFiles.pathExists.mockResolvedValue(false);
    const config = makeConfig();

    const result = await base.prepareMarkdownContent(
      '[Missing](files/nope.txt)',
      'index.md',
      '/repo/docs',
      config,
    );

    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked file not found: ${path.resolve('/repo/docs/files/nope.txt')}`,
    );
    expect(deps.safeFiles.copyFile).not.toHaveBeenCalled();
    expect(result).toContain('[Missing](files/nope.txt)');
  });

  it('embedLinkedMermaidFiles replaces local mmd links with mermaid code blocks', async () => {
    deps.safeFiles.readFileAsString.mockResolvedValue('graph TD; X-->Y;');
    const config = makeConfig({ embedMermaidDiagrams: true });

    const result = await base.prepareMarkdownContent(
      'See [diagram](diag.mmd)',
      'index.md',
      '/repo/docs',
      config,
    );

    expect(result).toContain('```mermaid');
    expect(result).toContain('graph TD; X-->Y;');
    expect(deps.logger.info).toHaveBeenCalledWith(
      `Embedded mermaid source from ${path.resolve('/repo/docs/diag.mmd')}`,
    );
  });

  it('embedLinkedMermaidFiles warns when linked mermaid file is missing or empty', async () => {
    const config = makeConfig({ embedMermaidDiagrams: true });

    deps.safeFiles.pathExists.mockResolvedValueOnce(false);
    await base.prepareMarkdownContent(
      'See [diagram](missing.mmd)',
      'index.md',
      '/repo/docs',
      config,
    );
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked mermaid file not found: ${path.resolve('/repo/docs/missing.mmd')}`,
    );

    deps.safeFiles.pathExists.mockResolvedValue(true);
    deps.safeFiles.readFileAsString.mockResolvedValueOnce('');
    await base.prepareMarkdownContent('See [diagram](empty.mmd)', 'index.md', '/repo/docs', config);
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked mermaid file appears to be empty: ${path.resolve('/repo/docs/empty.mmd')}`,
    );
  });

  it('convertMermaidToImages converts mermaid code blocks to images', async () => {
    deps.mermaid.generateUniqueMmdFilename.mockResolvedValue('diagram-abc.svg');
    const config = makeConfig({ embedMermaidDiagrams: false, generateWebsite: false });
    const md = ['```mermaid', 'graph TD; A-->B;', '```'].join('\n');

    const result = await base.prepareMarkdownContent(md, 'index.md', '/repo/docs', config);

    expect(deps.mermaid.diagramFromMermaidString).toHaveBeenCalledWith(
      'graph TD; A-->B;',
      path.join(path.resolve('/repo/dist'), 'diagram-abc.svg'),
    );
    expect(result).toContain('![');
    expect(result).toContain('diagram-abc.svg');
  });

  it('convertMermaidToImages converts linked mermaid files and uses page-relative URLs for websites', async () => {
    deps.safeFiles.readFileAsString.mockResolvedValue('graph TD; A-->B;');
    const config = makeConfig({ embedMermaidDiagrams: false, generateWebsite: true });
    const md = 'See [diagram](diag.mmd)';

    const result = await base.prepareMarkdownContent(md, 'index.md', '/repo/docs/nested', config);

    expect(deps.mermaid.diagramFromMermaidString).toHaveBeenCalledWith(
      'graph TD; A-->B;',
      path.resolve('/repo/dist/nested/diag.svg'),
    );
    expect(result).toContain('![diag.svg](diag.svg)');
  });

  it('generateDocumentHeader and buildDocumentBody produce the expected structure', async () => {
    deps.safeFiles.getFolderName.mockImplementation((dir: string, _root: string, home: string) =>
      dir.endsWith('docs') ? home : 'Section One',
    );
    const tree: TreeItem[] = [
      {
        name: 'Home',
        dir: '/repo/docs',
        level: 0,
        mdFiles: [{ name: 'index.md', content: '# Hi' }],
        mmdFiles: [],
        descendants: [],
      },
      {
        name: 'Section One',
        dir: '/repo/docs/section',
        level: 1,
        mdFiles: [{ name: 'one.md', content: 'Body' }],
        mmdFiles: [],
        descendants: [],
      },
    ] as unknown as TreeItem[];
    const config = makeConfig({ embedMermaidDiagrams: true });

    const header = base.generateDocumentHeader(tree, config);
    const body = await base.buildDocumentBody(tree, config);

    expect(header).toContain('# Demo Project');
    expect(header).toContain('* [Home](#Home)');
    expect(header).toContain('    * [Section One](#Section-One)');
    expect(body).toContain('# Home');
    expect(body).toContain('# Section One');
    expect(body).toContain('[Home](#Demo-Project)');
  });

  it('generateSourceTree delegates to safeFiles and logs the count', async () => {
    const tree = [{ name: 'Home' }, { name: 'Other' }] as unknown as TreeItem[];
    deps.safeFiles.generateTree.mockResolvedValue(tree);
    const config = makeConfig();

    const result = await base.generateSourceTree(config);

    expect(result).toBe(tree);
    expect(deps.safeFiles.generateTree).toHaveBeenCalledWith('/repo/docs', '/repo/docs', 'Home');
    expect(deps.logger.log).toHaveBeenCalledWith(expect.stringContaining('Parsed 2 folders.'));
  });

  it('prepareOutputFolder skips cleanup when disabled and allows remote web theme', async () => {
    const config = makeConfig({ webTheme: 'https://example.com/theme.css' });

    const ok = await base.prepareOutputFolder(OutputType.site, config, false);

    expect(ok).toBe(true);
    expect(deps.safeFiles.emptySubFolder).not.toHaveBeenCalled();
    expect(deps.safeFiles.copyFile).not.toHaveBeenCalled();
  });

  it('prepareOutputFolder returns false when emptying the target folder fails', async () => {
    deps.safeFiles.emptySubFolder.mockResolvedValue(false);
    const config = makeConfig();

    const ok = await base.prepareOutputFolder(OutputType.md, config, true);

    expect(ok).toBe(false);
    expect(deps.logger.error).toHaveBeenCalledWith('Failed to empty the target folder: /repo/dist');
  });

  it('convertMermaidToImages warns for missing or empty linked mermaid files and empty inline blocks', async () => {
    const config = makeConfig({ embedMermaidDiagrams: false, generateWebsite: false });

    deps.safeFiles.pathExists.mockResolvedValueOnce(false);
    await base.prepareMarkdownContent(
      'See [diagram](missing.mmd)',
      'index.md',
      '/repo/docs',
      config,
    );
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked mermaid file not found: ${path.resolve('/repo/docs/missing.mmd')}`,
    );

    deps.safeFiles.pathExists.mockResolvedValue(true);
    deps.safeFiles.readFileAsString.mockResolvedValueOnce('   ');
    await base.prepareMarkdownContent('See [diagram](empty.mmd)', 'index.md', '/repo/docs', config);
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Mermaid content empty at ${path.resolve('/repo/docs/empty.mmd')}`,
    );

    await base.prepareMarkdownContent(
      ['```mermaid', '   ', '```'].join('\n'),
      'index.md',
      '/repo/docs',
      config,
    );
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Mermaid content empty at ${path.resolve('/repo/dist')}`,
    );
  });

  it('handles non-local or non-mermaid links and image http urls without copying them', async () => {
    const config = makeConfig({ embedMermaidDiagrams: false });
    const md = [
      '![Remote](https://example.com/logo.png)',
      '',
      '[External mermaid](https://example.com/diag.mmd)',
      '',
      '```js',
      'console.log("hi")',
      '```',
    ].join('\n');

    const result = await base.prepareMarkdownContent(md, 'index.md', '/repo/docs', config);

    expect(deps.safeFiles.copyFile).not.toHaveBeenCalled();
    expect(result).toContain('https://example.com/logo.png');
    expect(result).toContain('https://example.com/diag.mmd');
    expect(result).toContain('console.log("hi")');
  });

  it('ignores non-local and non-mermaid links when embedding mermaid links', async () => {
    const config = makeConfig({ embedMermaidDiagrams: true });
    const md = [
      '[External mermaid](https://example.com/diag.mmd)',
      '',
      '[Regular](readme.md)',
    ].join('\n');

    const result = await base.prepareMarkdownContent(md, 'index.md', '/repo/docs', config);

    expect(result).toContain('https://example.com/diag.mmd');
    expect(result).toContain('[Regular](readme.md)');
  });

  it('handles undefined mermaid content and undefined mdFiles safely', async () => {
    const config = makeConfig({ embedMermaidDiagrams: false });
    deps.safeFiles.readFileAsString.mockResolvedValueOnce(undefined as unknown as string);
    await base.prepareMarkdownContent('See [diagram](diag.mmd)', 'index.md', '/repo/docs', config);
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Mermaid content empty at ${path.resolve('/repo/docs/diag.mmd')}`,
    );

    const out = await base.processMarkdownDocument(
      { name: 'X', dir: '/repo/docs', level: 0, descendants: [] } as unknown as TreeItem,
      config,
    );
    expect(out).toBe('\n\n');
  });

  it('blocks linked files that resolve outside the root folder', async () => {
    const config = makeConfig();

    const result = await base.prepareMarkdownContent(
      '![Outside](../../outside.png)\n\n[Outside](../../outside.txt)',
      'index.md',
      '/repo/docs',
      config,
    );

    expect(deps.safeFiles.copyFile).not.toHaveBeenCalled();
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked file is outside the allowed root folder: ${path.resolve('/repo/docs/../../outside.png')}`,
    );
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked file is outside the allowed root folder: ${path.resolve('/repo/docs/../../outside.txt')}`,
    );
    expect(result).toContain('[Outside](../../outside.txt)');
  });

  it('blocks mermaid links that resolve outside the root folder', async () => {
    const embedConfig = makeConfig({ embedMermaidDiagrams: true });
    await base.prepareMarkdownContent(
      'See [diagram](../../evil.mmd)',
      'index.md',
      '/repo/docs',
      embedConfig,
    );
    expect(deps.safeFiles.readFileAsString).not.toHaveBeenCalled();
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked mermaid file is outside the allowed root folder: ${path.resolve('/repo/docs/../../evil.mmd')}`,
    );

    vi.clearAllMocks();
    const convertConfig = makeConfig({ embedMermaidDiagrams: false });
    await base.prepareMarkdownContent(
      'See [diagram](../../evil.mmd)',
      'index.md',
      '/repo/docs',
      convertConfig,
    );
    expect(deps.mermaid.diagramFromMermaidString).not.toHaveBeenCalled();
    expect(deps.logger.warn).toHaveBeenCalledWith(
      `Linked mermaid file is outside the allowed root folder: ${path.resolve('/repo/docs/../../evil.mmd')}`,
    );
  });

  it('sets a default image alt when copying an image without alt text', async () => {
    const config = makeConfig();
    const markdownContent = {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'image',
              url: 'images/picture.png',
              alt: null,
            },
          ],
        },
      ],
    } as unknown as Root;

    await base.copyLinkedFiles(markdownContent, '/repo/docs', config);

    expect(markdownContent.children[0].children[0].alt).toBe('picture');
  });

  it('logs errors when mermaid conversion, embedding, copy, or markdown processing throws', async () => {
    const config = makeConfig({ embedMermaidDiagrams: false });

    deps.mermaid.diagramFromMermaidString.mockRejectedValueOnce(new Error('svg fail'));
    await base.prepareMarkdownContent(
      ['```mermaid', 'graph TD; A-->B;', '```'].join('\n'),
      'index.md',
      '/repo/docs',
      config,
    );
    expect(deps.logger.error).toHaveBeenCalledWith(
      `Failed to process Mermaid file: ${path.resolve('/repo/docs')}`,
      expect.any(Error),
    );

    deps.safeFiles.readFileAsString.mockRejectedValueOnce(new Error('read fail'));
    await base.prepareMarkdownContent(
      'See [diagram](diag.mmd)',
      'index.md',
      '/repo/docs',
      makeConfig({ embedMermaidDiagrams: true }),
    );
    expect(deps.logger.error).toHaveBeenCalledWith(
      `Failed to process linked Mermaid file: ${path.resolve('/repo/docs/diag.mmd')}`,
      expect.any(Error),
    );

    deps.safeFiles.copyFile.mockRejectedValueOnce(new Error('copy fail'));
    await base.prepareMarkdownContent('[Doc](file.txt)', 'index.md', '/repo/docs', makeConfig());
    expect(deps.logger.error).toHaveBeenCalledWith(
      `Failed to copy linked item ${path.resolve('/repo/docs/file.txt')}`,
      expect.any(Error),
    );

    const throwingBase = new ProcessorBase(
      deps.safeFiles as unknown as SafeFiles,
      deps.logger as unknown as CliLogger,
      deps.mermaid as unknown as MermaidProcessor,
    );
    vi.spyOn(throwingBase, 'prepareMarkdownContent').mockRejectedValueOnce(new Error('boom'));
    const out = await throwingBase.processMarkdownDocument(
      {
        name: 'X',
        dir: '/repo/docs',
        level: 0,
        mdFiles: [{ name: 'a.md', content: 'x' }],
        mmdFiles: [],
        descendants: [],
      } as unknown as TreeItem,
      makeConfig(),
    );
    expect(out).toBe('\n\n');
    expect(deps.logger.error).toHaveBeenCalledWith(
      'Failed to process markdown file: /repo/docs/a.md',
      expect.any(Error),
    );
  });
});
