import inquirer from 'inquirer';
import path from 'node:path';
import chalk from 'chalk';
import { CliLogger } from './cli-logger.js';
import { Paths } from './paths.js';
import { SafeFiles } from './safe-files.js';
import * as Constants from '../types/constants.js';

export type ProjectTemplate = 'sample' | 'clean' | 'empty';

const SAMPLE_DOCUMENT_PATHS = [
  'src/c4dslbuilder.figlet.png',
  'src/context.md',
  'src/context.mmd',
  'src/inline.md',
  'src/kanban.mmd',
  'src/linked.md',
  'src/Other Files',
];

export class ProjectCreator {
  logger: CliLogger;

  constructor(
    private readonly safeFiles: SafeFiles = new SafeFiles(),
    private readonly paths: Paths = new Paths(),
  ) {
    this.logger = new CliLogger(ProjectCreator.name);
  }

  async isValidProjectFolderName(name: string): Promise<boolean | string> {
    if (!/^[\w\s-]{2,}$/.test(name.trim())) {
      return 'Name must be at least 2 characters and contain only letters, numbers, spaces, hyphens, or underscores';
    }

    const targetPath = path.resolve(process.cwd(), name.trim());
    const folderExists = await this.safeFiles.pathExists(targetPath);
    if (folderExists) {
      return 'A folder with this name already exists';
    }

    return true;
  }

  async promptForProjectName(): Promise<string> {
    const { projectName } = await inquirer.prompt([
      {
        name: 'projectName',
        type: 'input',
        message: 'Enter your project name:',
        validate: this.isValidProjectFolderName.bind(this),
      },
    ]);
    return projectName;
  }

  async promptForProjectTemplate(): Promise<ProjectTemplate> {
    const { projectTemplate } = await inquirer.prompt<{ projectTemplate: ProjectTemplate }>([
      {
        name: 'projectTemplate',
        type: 'select',
        message: 'Choose project template:',
        choices: [
          { name: 'Sample project (with example documents)', value: 'sample' },
          { name: 'Clean start (scaffold folders only)', value: 'clean' },
          {
            name: "Leave the folder empty, I'll create the folder structure myself",
            value: 'empty',
          },
        ],
        default: 'clean',
      },
    ]);
    return projectTemplate;
  }

  private async ensureCacheFileIsIgnored(targetPath: string): Promise<void> {
    const gitignorePath = path.join(targetPath, '.gitignore');
    const existing = (await this.safeFiles.readFileAsString(gitignorePath)) ?? '';
    if (existing.split('\n').some((line) => line.trim() === Constants.CACHE_FILENAME)) {
      return;
    }
    const prefix = existing.trim() ? `${existing.trimEnd()}\n` : '';
    await this.safeFiles.writeFile(gitignorePath, `${prefix}${Constants.CACHE_FILENAME}\n`);
  }

  private sampleExclusionFilter(templatePath: string): (source: string) => boolean {
    const samplePaths = new Set(
      SAMPLE_DOCUMENT_PATHS.map((item) => path.resolve(templatePath, item)),
    );
    return (source: string) => !samplePaths.has(path.resolve(source));
  }

  async createNewProject(): Promise<string | null> {
    try {
      const projectName = await this.promptForProjectName();
      const projectTemplate = await this.promptForProjectTemplate();

      const targetPath = path.resolve(process.cwd(), projectName);
      if (path.dirname(targetPath) !== process.cwd()) {
        throw new Error(`Refusing to create project outside the current folder: ${targetPath}`);
      }
      if (await this.safeFiles.pathExists(targetPath)) {
        throw new Error(`A folder with this name already exists: ${targetPath}`);
      }

      const templatePath = path.resolve(
        this.paths.getPathFromMeta(import.meta.url),
        '../../template',
      );

      await this.safeFiles.createDir(targetPath);

      if (projectTemplate === 'sample') {
        await this.safeFiles.copyFile(templatePath, targetPath);
      } else if (projectTemplate === 'clean') {
        await this.safeFiles.copyFile(
          templatePath,
          targetPath,
          this.sampleExclusionFilter(templatePath),
        );
      }

      const initialConfig = {
        projectName: projectName,
        rootFolder: Constants.DEFAULT_ROOT,
        distFolder: Constants.DEFAULT_DIST,
      };
      await this.safeFiles.writeFile(
        path.join(targetPath, Constants.CONFIG_FILENAME),
        `${JSON.stringify(initialConfig, null, 2)}\n`,
      );
      await this.ensureCacheFileIsIgnored(targetPath);

      this.logger.log(chalk.green(`\n✅ Project '${projectName}' created successfully.`));

      return targetPath;
    } catch (error) {
      this.logger.error('Error creating project.', error);
      return null;
    }
  }
}
