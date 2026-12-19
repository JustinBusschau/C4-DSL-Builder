import path from 'node:path';
import chalk from 'chalk';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import { visit } from 'unist-util-visit';
import { unified } from 'unified';
import { BuildConfig } from '../types/build-config.js';
import { CliLogger } from './cli-logger.js';
import { SafeFiles } from './safe-files.js';
import { TreeItem } from '../types/tree-item.js';
import { MermaidProcessor } from './mermaid-processor.js';
import type { Handle } from 'mdast-util-to-markdown';
import { toString } from 'mdast-util-to-string';
import type { Root, Code, Image, Link, Parent } from 'mdast';

export enum OutputType {
  md = 'md',
  pdf = 'pdf',
  site = 'site',
}

type MermaidSource =
  { kind: 'file'; absolutePath: string } | { kind: 'inline'; content: string; baseDir: string };

type MermaidFileRef = {
  node: Link | Code;
  absolutePath: string;
  destPath: string;
  index: number;
  parent: Parent;
  source: MermaidSource;
};

type LinkedFileRef = {
  node: Link | Image;
  absolutePath: string;
  destPath: string;
  relativePath: string;
  urlSuffix: string;
};

export class ProcessorBase {
  constructor(
    protected readonly safeFiles: SafeFiles,
    protected readonly logger: CliLogger,
    protected readonly mermaid: MermaidProcessor,
  ) {}

  private isLocalPath(url: string): boolean {
    return !url.startsWith('#') && !url.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(url);
  }

  private splitUrlSuffix(url: string): { filePart: string; suffix: string } {
    const suffixIndex = url.search(/[?#]/);
    if (suffixIndex === -1) {
      return { filePart: url, suffix: '' };
    }
    return { filePart: url.slice(0, suffixIndex), suffix: url.slice(suffixIndex) };
  }

  private urlToFilePath(url: string): string {
    const { filePart } = this.splitUrlSuffix(url);
    try {
      return decodeURIComponent(filePart);
    } catch {
      this.logger.warn(`Could not decode link URL: ${url}`);
      return filePart;
    }
  }

  private isInsideRoot(absolutePath: string, rootFolder: string): boolean {
    const relative = path.relative(path.resolve(rootFolder), path.resolve(absolutePath));
    return (
      relative === '' ||
      (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
    );
  }

  private toDistPath(absolutePath: string, buildConfig: BuildConfig): string {
    const relative = path.relative(
      path.resolve(buildConfig.rootFolder),
      path.resolve(absolutePath),
    );
    return path.resolve(buildConfig.distFolder, relative);
  }

  private toDistRelative(destPath: string, buildConfig: BuildConfig): string {
    return path.relative(path.resolve(buildConfig.distFolder), destPath);
  }

  private outputPageDir(contentLocation: string, buildConfig: BuildConfig): string {
    if (buildConfig.generateWebsite) {
      return path.resolve(this.toDistPath(contentLocation, buildConfig));
    }
    return path.resolve(buildConfig.distFolder);
  }

  private collectMermaidLinks(
    markdownContent: Root,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): MermaidFileRef[] {
    const mmdFiles: MermaidFileRef[] = [];

    visit(markdownContent, 'link', (node, index, parent) => {
      if (
        !this.isLocalPath(node.url) ||
        !node.url.endsWith('.mmd') ||
        typeof index !== 'number' ||
        !parent
      ) {
        return;
      }

      const absolutePath = path.resolve(contentLocation, this.urlToFilePath(node.url));
      if (!this.isInsideRoot(absolutePath, buildConfig.rootFolder)) {
        this.logger.warn(`Linked mermaid file is outside the allowed root folder: ${absolutePath}`);
        return;
      }

      const destPath = this.toDistPath(absolutePath, buildConfig).replace('.mmd', '.svg');
      mmdFiles.push({
        node,
        absolutePath,
        destPath,
        index,
        parent,
        source: { kind: 'file', absolutePath },
      });
    });

    return mmdFiles;
  }

  private collectMermaidCodeBlocks(
    markdownContent: Root,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): MermaidFileRef[] {
    const mmdFiles: MermaidFileRef[] = [];

    visit(markdownContent, 'code', (node, index, parent) => {
      if (node.lang !== 'mermaid' || typeof index !== 'number' || !parent) {
        return;
      }

      const absolutePath = path.resolve(contentLocation);
      const destPath = path.resolve(this.toDistPath(absolutePath, buildConfig));
      mmdFiles.push({
        node,
        absolutePath,
        destPath,
        index,
        parent,
        source: { kind: 'inline', content: node.value, baseDir: destPath },
      });
    });

    return mmdFiles;
  }

  private async resolveMermaidSource(
    source: MermaidSource,
  ): Promise<{ content: string; destPath?: string } | null> {
    if (source.kind === 'file') {
      if (!(await this.safeFiles.pathExists(source.absolutePath))) {
        this.logger.warn(`Linked mermaid file not found: ${source.absolutePath}`);
        return null;
      }
      const content = (await this.safeFiles.readFileAsString(source.absolutePath)) ?? '';
      if (!content.trim()) {
        this.logger.warn(`Mermaid content empty at ${source.absolutePath}`);
        return null;
      }
      return { content };
    }

    if (!source.content.trim()) {
      this.logger.warn(`Mermaid content empty at ${source.baseDir}`);
      return null;
    }
    const uniqueName = await this.mermaid.generateUniqueMmdFilename(source.baseDir);
    return { content: source.content, destPath: path.join(source.baseDir, uniqueName) };
  }

  private async processMermaidFile(
    file: MermaidFileRef,
    buildConfig: BuildConfig,
    contentLocation: string,
  ): Promise<void> {
    try {
      const resolved = await this.resolveMermaidSource(file.source);
      if (!resolved) {
        return;
      }

      const destPath = resolved.destPath ?? file.destPath;
      await this.mermaid.diagramFromMermaidString(resolved.content, destPath);

      const imgUrl = path.relative(this.outputPageDir(contentLocation, buildConfig), destPath);
      file.parent.children.splice(file.index, 1, {
        type: 'paragraph',
        children: [
          {
            type: 'image',
            alt: path.basename(destPath),
            url: imgUrl,
          },
        ],
      });
    } catch (error) {
      this.logger.error(`Failed to process Mermaid file: ${file.absolutePath}`, error);
    }
  }

  async convertMermaidToImages(
    markdownContent: Root,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): Promise<void> {
    const mmdFiles = [
      ...this.collectMermaidLinks(markdownContent, contentLocation, buildConfig),
      ...this.collectMermaidCodeBlocks(markdownContent, contentLocation, buildConfig),
    ];

    for (const file of mmdFiles) {
      await this.processMermaidFile(file, buildConfig, contentLocation);
    }
  }

  async embedLinkedMermaidFiles(
    markdownContent: Root,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): Promise<void> {
    const mmdLinks: Array<{ node: Link; index: number; parent: Parent; absolutePath: string }> = [];

    visit(markdownContent, 'link', (node, index, parent) => {
      if (
        !this.isLocalPath(node.url) ||
        !node.url.endsWith('.mmd') ||
        typeof index !== 'number' ||
        !parent
      ) {
        return;
      }
      const absolutePath = path.resolve(contentLocation, this.urlToFilePath(node.url));
      if (!this.isInsideRoot(absolutePath, buildConfig.rootFolder)) {
        this.logger.warn(`Linked mermaid file is outside the allowed root folder: ${absolutePath}`);
        return;
      }
      mmdLinks.push({
        node,
        index,
        parent,
        absolutePath,
      });
    });

    for (const mmdLink of mmdLinks) {
      try {
        if (!(await this.safeFiles.pathExists(mmdLink.absolutePath))) {
          this.logger.warn(`Linked mermaid file not found: ${mmdLink.absolutePath}`);
          continue;
        }

        const mermaidContent = await this.safeFiles.readFileAsString(mmdLink.absolutePath);
        if (!mermaidContent) {
          this.logger.warn(`Linked mermaid file appears to be empty: ${mmdLink.absolutePath}`);
          continue;
        }

        mmdLink.parent.children.splice(mmdLink.index, 1, {
          type: 'code',
          lang: 'mermaid',
          value: mermaidContent,
        });

        this.logger.info(`Embedded mermaid source from ${mmdLink.absolutePath}`);
      } catch (error) {
        this.logger.error(`Failed to process linked Mermaid file: ${mmdLink.absolutePath}`, error);
      }
    }
  }

  private collectLinkedFiles(
    markdownContent: Root,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): LinkedFileRef[] {
    const linkedFiles: LinkedFileRef[] = [];

    visit(markdownContent, 'image', (node: Image) => {
      if (!this.isLocalPath(node.url)) {
        return;
      }
      const { suffix } = this.splitUrlSuffix(node.url);
      const absolutePath = path.resolve(contentLocation, this.urlToFilePath(node.url));
      if (!this.isInsideRoot(absolutePath, buildConfig.rootFolder)) {
        this.logger.warn(`Linked file is outside the allowed root folder: ${absolutePath}`);
        return;
      }
      const destPath = this.toDistPath(absolutePath, buildConfig);
      linkedFiles.push({
        node,
        absolutePath,
        destPath,
        relativePath: this.toDistRelative(destPath, buildConfig),
        urlSuffix: suffix,
      });
    });

    visit(markdownContent, 'link', (node, index, parent) => {
      if (
        !this.isLocalPath(node.url) ||
        node.url.endsWith('.mmd') ||
        typeof index !== 'number' ||
        !parent
      ) {
        return;
      }
      const { suffix } = this.splitUrlSuffix(node.url);
      const absolutePath = path.resolve(contentLocation, this.urlToFilePath(node.url));
      if (!this.isInsideRoot(absolutePath, buildConfig.rootFolder)) {
        this.logger.warn(`Linked file is outside the allowed root folder: ${absolutePath}`);
        return;
      }
      const destPath = this.toDistPath(absolutePath, buildConfig);
      linkedFiles.push({
        node,
        absolutePath,
        destPath,
        relativePath: this.toDistRelative(destPath, buildConfig),
        urlSuffix: suffix,
      });
    });

    return linkedFiles;
  }

  private rewriteCopiedLink(
    node: Link | Image,
    absolutePath: string,
    destPath: string,
    pageOutputDir: string,
    buildConfig: BuildConfig,
    urlSuffix: string,
  ): void {
    if (node.type === 'image') {
      node.url = `${path.relative(pageOutputDir, destPath)}${urlSuffix}`;
      node.alt = node.alt ?? path.basename(absolutePath, path.extname(absolutePath));
      return;
    }

    if (destPath.endsWith('.md')) {
      node.url = `${path.relative(pageOutputDir, destPath)}${urlSuffix}`;
      return;
    }

    // non-md links should not be compiled and are resolved from the site root
    // (https://docsify.js.org/#/helpers?id=ignore-to-compile-link)
    const siteRelative = this.toDistRelative(destPath, buildConfig)
      .split(path.sep)
      .map((segment) => encodeURIComponent(segment))
      .join('/');
    node.url = `${siteRelative}${urlSuffix} ':ignore'`;
  }

  async copyLinkedFiles(
    markdownContent: Root,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): Promise<void> {
    const linkedFiles = this.collectLinkedFiles(markdownContent, contentLocation, buildConfig);
    const pageOutputDir = this.outputPageDir(contentLocation, buildConfig);

    for (const linkedItem of linkedFiles) {
      try {
        if (!(await this.safeFiles.pathExists(linkedItem.absolutePath))) {
          this.logger.warn(`Linked file not found: ${linkedItem.absolutePath}`);
          continue;
        }
        await this.safeFiles.copyFile(linkedItem.absolutePath, linkedItem.destPath);
        this.rewriteCopiedLink(
          linkedItem.node,
          linkedItem.absolutePath,
          linkedItem.destPath,
          pageOutputDir,
          buildConfig,
          linkedItem.urlSuffix,
        );
        this.logger.info(`Copied file to ${linkedItem.relativePath}`);
      } catch (err) {
        this.logger.error(`Failed to copy linked item ${linkedItem.absolutePath}`, err);
      }
    }
  }

  async prepareMarkdownContent(
    content: string,
    mdName: string,
    contentLocation: string,
    buildConfig: BuildConfig,
  ): Promise<string> {
    const markdownContent = unified().use(remarkParse).parse(content);
    const linkHandler: Handle = (node, _parent, _context) => {
      const linkText = toString(node);
      const url = (node as Link).url;
      return `[${linkText}](${url})`;
    };

    this.logger.info(`Copying linked files in ${contentLocation} ...`);
    await this.copyLinkedFiles(markdownContent, contentLocation, buildConfig);

    if (buildConfig.embedMermaidDiagrams) {
      this.logger.info(`Converting linked Mermaid files to embedded code blocks in ${mdName} ...`);
      await this.embedLinkedMermaidFiles(markdownContent, contentLocation, buildConfig);
    } else {
      this.logger.info(`Converting Mermaid documents in ${mdName} to linked SVG images ...`);
      await this.convertMermaidToImages(markdownContent, contentLocation, buildConfig);
    }
    this.logger.info('... Done!');

    return unified()
      .use(remarkStringify, { handlers: { link: linkHandler } })
      .stringify(markdownContent);
  }

  async processMarkdownDocument(item: TreeItem, buildConfig: BuildConfig): Promise<string> {
    const texts: string[] = [];

    for (const mdFile of item.mdFiles ?? []) {
      try {
        const processed = await this.prepareMarkdownContent(
          mdFile.content,
          mdFile.name,
          item.dir,
          buildConfig,
        );
        texts.push(processed);
      } catch (error) {
        this.logger.error(`Failed to process markdown file: ${item.dir}/${mdFile.name}`, error);
      }
    }

    return '\n\n' + texts.join('\n\n');
  }

  async buildDocumentBody(tree: TreeItem[], buildConfig: BuildConfig): Promise<string> {
    let docBody = '';

    for (const item of tree) {
      const name = this.safeFiles.getFolderName(
        item.dir,
        buildConfig.rootFolder,
        buildConfig.homepageName,
      );
      docBody += `\n\n# ${name}`;

      if (name !== buildConfig.homepageName) {
        docBody += `\n\n[${buildConfig.homepageName}](#${encodeURI(buildConfig.projectName).replaceAll('%20', '-')})`;
      }

      docBody += '\n\n';
      docBody += await this.processMarkdownDocument(item, buildConfig);
    }

    return docBody;
  }

  generateDocumentHeader(tree: TreeItem[], buildConfig: BuildConfig): string {
    const docHeader = `# ${buildConfig.projectName}\n\n`;

    const toc = tree
      .map((item) => {
        const indent = '    '.repeat(item.level);
        return `${indent}* [${item.name}](#${encodeURI(item.name).replaceAll('%20', '-')})`;
      })
      .join('\n');

    return `${docHeader}\n${toc}\n\n---`;
  }

  private async copyLocalWebTheme(buildConfig: BuildConfig): Promise<boolean> {
    const webTheme = buildConfig.webTheme.trim();
    if (!webTheme || webTheme.startsWith('http')) {
      return true;
    }

    const themePath = path.resolve(buildConfig.rootFolder, webTheme);
    if (!(await this.safeFiles.pathExists(themePath))) {
      this.logger.error(`Could not find docsufy theme (CSS) file at ${themePath}`);
      return false;
    }

    const destPath = path.resolve(this.toDistPath(themePath, buildConfig));
    await this.safeFiles.copyFile(themePath, destPath);
    return true;
  }

  async prepareOutputFolder(
    type: OutputType,
    buildConfig: BuildConfig,
    cleanBeforeBuild: boolean = true,
  ): Promise<boolean> {
    const targetFolderBase = buildConfig.distFolder;
    if (!targetFolderBase?.trim?.() || targetFolderBase === 'undefined') {
      this.logger.error(`Please run \`config\` before attempting to run \`${type}\`.`);
      return false;
    }

    const targetFolder = path.join(targetFolderBase);
    if (cleanBeforeBuild && !(await this.safeFiles.emptySubFolder(targetFolder))) {
      this.logger.error(`Failed to empty the target folder: ${targetFolder}`);
      return false;
    }

    if (!(await this.copyLocalWebTheme(buildConfig))) {
      return false;
    }

    this.logger.log(
      chalk.green(`\nBuilding ${type.toUpperCase()} documentation in ./${targetFolder}`),
    );
    return true;
  }

  async generateSourceTree(buildConfig: BuildConfig): Promise<TreeItem[]> {
    const tree = await this.safeFiles.generateTree(
      buildConfig.rootFolder,
      buildConfig.rootFolder,
      buildConfig.homepageName,
    );

    this.logger.log(chalk.magenta(`Parsed ${tree.length} folders.\n`));
    return tree;
  }
}
