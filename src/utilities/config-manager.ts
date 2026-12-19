import inquirer, { DistinctQuestion } from 'inquirer';
import chalk from 'chalk';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { CliLogger } from './cli-logger.js';
import { BuildConfig } from '../types/build-config.js';
import * as Constants from '../types/constants.js';
import { readConfigFile, writeConfigFile, type ConfigData } from './config-file.js';

export class ConfigManager {
  constructor(private readonly logger: CliLogger = new CliLogger(ConfigManager.name)) {}

  private get configFilePath(): string {
    return path.join(process.cwd(), Constants.CONFIG_FILENAME);
  }

  private readConfig(): ConfigData | null {
    try {
      return readConfigFile(this.configFilePath);
    } catch (error) {
      this.logger.error('Error accessing config store.', error);
      return null;
    }
  }

  private writeConfig(data: ConfigData): void {
    try {
      writeConfigFile(this.configFilePath, data);
    } catch (error) {
      this.logger.error('Error writing config store.', error);
    }
  }

  private getStoredValue(key: string): string | boolean | undefined {
    const config = this.readConfig();
    if (!config) {
      this.logger.error('Failed to open config store.');
      return undefined;
    }

    const configValue = config[key] as string | boolean | undefined;
    if (configValue === undefined) {
      this.logger.warn(`Configuration key ${key} not found.`);
      return undefined;
    }

    return configValue;
  }

  private printConfigValue(title: string, value: string) {
    this.logger.log(`${title.padEnd(40)} : ${value}`);
  }

  /* c8 ignore next 6 -- @preserve -- c8 stubbornly refuses to acknowledge we're testing this */
  private boolValueToString(value: boolean): string {
    if (value) {
      return 'Yes';
    }
    return 'No';
  }

  private numValueToString(value: number | string): string {
    return value.toString();
  }

  private getPrintValue(value: string): string {
    return value?.trim?.() && value !== 'undefined' ? chalk.green(value) : chalk.red('Not set');
  }

  private isValidProjectName(input: string): string | boolean {
    return (
      /^[\w\s-]{2,}$/.test(input.trim()) ||
      'Name must be at least 2 characters and contain only letters, numbers, spaces, hyphens, or underscores'
    );
  }

  private hashPassword(password: string): string {
    return createHash('sha256').update(password).digest('hex');
  }

  private isValidUrl(input: string): string | boolean {
    if (!input?.trim()) return true;
    try {
      new URL(input);
      return true;
    } catch {
      return 'Please enter a valid URL.';
    }
  }

  getStrConfigValue(key: string): string {
    const configValue = this.getStoredValue(key);
    if (typeof configValue === 'string') {
      return configValue;
    }
    this.logger.info(`Expected string for ${key}, but got ${typeof configValue}`);
    return '';
  }

  getBoolConfigValue(key: string): boolean {
    const configValue = this.getStoredValue(key);
    if (typeof configValue === 'boolean') {
      return configValue;
    }

    // cater for string representations of booleans
    if (typeof configValue === 'string') {
      if (configValue.toLowerCase() === 'true' || configValue.toLowerCase() === 'yes') {
        return true;
      }
      if (configValue.toLowerCase() === 'false' || configValue.toLowerCase() === 'no') {
        return false;
      }
    }

    this.logger.info(`Expected boolean for ${key}, but got ${typeof configValue}`);
    return false;
  }

  getNumConfigValue(key: string): number {
    const configValue = this.getStoredValue(key);
    const num = typeof configValue === 'number' ? configValue : Number(configValue);
    if (Number.isNaN(num)) {
      this.logger.info(`Expected number for ${key}, but got ${typeof configValue}`);
      return 0;
    }
    return num;
  }

  setConfigValue(key: string, value: string | boolean | number): void {
    const config = this.readConfig();
    if (!config) {
      this.logger.error('Failed to open config store.');
      return;
    }

    config[key] = value;
    this.writeConfig(config);
  }

  deleteConfig(key: string): void {
    const config = this.readConfig();
    if (!config) {
      this.logger.error('Failed to open config store.');
      return;
    }

    delete config[key];
    this.writeConfig(config);
  }

  resetConfig(): void {
    const config = this.readConfig();
    if (!config) {
      this.logger.error('Failed to open config store.');
      return;
    }

    const projectName = this.getStrConfigValue('projectName');
    this.writeConfig({ projectName });

    this.logger.log(chalk.yellow(`✅ Configuration has been reset for project ${projectName}.`));
  }

  listConfig(): void {
    this.logger.log(chalk.cyan('Current Configuration\n'));
    this.printConfigValue(
      'Project name',
      this.getPrintValue(this.getStrConfigValue('projectName')),
    );
    this.printConfigValue(
      'Homepage Name',
      this.getPrintValue(this.getStrConfigValue('homepageName')),
    );
    this.printConfigValue('Root Folder', this.getPrintValue(this.getStrConfigValue('rootFolder')));
    this.printConfigValue(
      'Destination Folder',
      this.getPrintValue(this.getStrConfigValue('distFolder')),
    );
    this.printConfigValue(
      'Structurizr DSL CLI to use',
      this.getPrintValue(this.getStrConfigValue('dslCli')),
    );
    this.printConfigValue(
      'Where Structurizr starts looking for diagrams to extract',
      this.getPrintValue(this.getStrConfigValue('workspaceDsl')),
    );
    this.printConfigValue(
      'Embed Mermaid diagrams?',
      this.getPrintValue(this.boolValueToString(this.getBoolConfigValue('embedMermaidDiagrams'))),
    );
    this.printConfigValue('PDF CSS', this.getPrintValue(this.getStrConfigValue('pdfCss')));
    this.printConfigValue(
      'Port Number',
      this.getPrintValue(this.numValueToString(this.getNumConfigValue('servePort'))),
    );
    this.printConfigValue('Repo URL', this.getPrintValue(this.getStrConfigValue('repoName')));
    this.printConfigValue(
      'Docsify stylesheet',
      this.getPrintValue(this.getStrConfigValue('webTheme')),
    );
    this.printConfigValue(
      'Enable website search',
      this.getPrintValue(this.boolValueToString(this.getBoolConfigValue('webSearch'))),
    );
    this.printConfigValue(
      'Docsify template',
      this.getPrintValue(this.getStrConfigValue('docsifyTemplate')),
    );
    this.printConfigValue(
      'Password protected',
      this.getPrintValue(this.boolValueToString(this.getBoolConfigValue('passwordProtected'))),
    );
    this.printConfigValue('Logo', this.getPrintValue(this.getStrConfigValue('logo')));
    this.printConfigValue(
      'Logo alignment',
      this.getPrintValue(this.getStrConfigValue('logoAlign')),
    );
    this.printConfigValue(
      'Logo position',
      this.getPrintValue(this.getStrConfigValue('logoPosition')),
    );
  }

  async setConfig(): Promise<void> {
    this.logger.log(chalk.cyan('Configure your project settings:\n'));

    type ConfigAnswers = BuildConfig & { password?: string };
    const questions: DistinctQuestion<ConfigAnswers>[] = [
      {
        type: 'input',
        name: 'projectName',
        message: 'Project name:',
        default: this.getStrConfigValue('projectName'),
        validate: this.isValidProjectName.bind(this),
      },
      {
        type: 'input',
        name: 'homepageName',
        message: 'Homepage name:',
        default: this.getStrConfigValue('homepageName') || 'Overview',
      },
      {
        type: 'input',
        name: 'rootFolder',
        message: 'Root folder:',
        default: this.getStrConfigValue('rootFolder') || Constants.DEFAULT_ROOT,
      },
      {
        type: 'input',
        name: 'distFolder',
        message: 'Destination folder:',
        default: this.getStrConfigValue('distFolder') || Constants.DEFAULT_DIST,
      },
      {
        type: 'confirm',
        name: 'embedMermaidDiagrams',
        message:
          'Embed Mermaid diagrams? (Set this to NO / false to replace mermaid diagrams with a link to an image)',
        default:
          this.getStoredValue('embedMermaidDiagrams') === undefined
            ? true
            : this.getBoolConfigValue('embedMermaidDiagrams'),
      },
      {
        type: 'select',
        name: 'dslCli',
        message: 'Which Structurizr installation would you prefer to use:',
        choices: ['structurizr', 'docker'],
        default: this.getStrConfigValue('dslCli') === 'docker' ? 'docker' : 'structurizr',
      },
      {
        type: 'input',
        name: 'workspaceDsl',
        message: 'Where should the Structurizr CLI start looking when exporting diagrams:',
        default: this.getStrConfigValue('workspaceDsl') || 'workspace.dsl',
      },
      {
        type: 'input',
        name: 'pdfCss',
        message: 'PDF CSS file path:',
        default: this.getStrConfigValue('pdfCss') || '_resources/pdf.css',
      },
      {
        type: 'number',
        name: 'servePort',
        message: 'Port number:',
        default: this.getNumConfigValue('servePort') || 3030,
      },
      {
        type: 'input',
        name: 'repoName',
        message: 'Repository URL:',
        default: this.getStrConfigValue('repoName') || '',
        validate: this.isValidUrl.bind(this),
      },
      {
        type: 'input',
        name: 'webTheme',
        message: 'Website Docsify theme (URL):',
        default:
          this.getStrConfigValue('webTheme') || 'https://unpkg.com/docsify/lib/themes/vue.css',
        validate: this.isValidUrl.bind(this),
      },
      {
        type: 'confirm',
        name: 'webSearch',
        message: 'Enable website search?',
        default:
          this.getStoredValue('webSearch') === undefined
            ? true
            : this.getBoolConfigValue('webSearch'),
      },
      {
        type: 'input',
        name: 'docsifyTemplate',
        message: 'Local path to a custom Docsify template:',
        default: this.getStrConfigValue('docsifyTemplate') || '',
      },
      {
        type: 'confirm',
        name: 'passwordProtected',
        message:
          'Password protect the documentation site? (client-side deterrent only, not secure access control)',
        default:
          this.getStoredValue('passwordProtected') === undefined
            ? false
            : this.getBoolConfigValue('passwordProtected'),
      },
      {
        type: 'password',
        name: 'password',
        message: 'Enter password:',
        when: (answers) => answers.passwordProtected,
        validate: (input) => input.length >= 1 || 'Password cannot be empty',
      },
      {
        type: 'input',
        name: 'logo',
        message: 'Logo file path (relative to root folder):',
        default: this.getStrConfigValue('logo') || '',
      },
      {
        type: 'select',
        name: 'logoAlign',
        message: 'Logo alignment:',
        choices: ['left', 'center', 'right'],
        default: this.getStrConfigValue('logoAlign') || 'left',
        when: (answers) => !!answers.logo,
      },
      {
        type: 'select',
        name: 'logoPosition',
        message: 'Logo position:',
        choices: ['above', 'below'],
        default: this.getStrConfigValue('logoPosition') || 'above',
        when: (answers) => !!answers.logo,
      },
    ];
    const answers = (await inquirer.prompt(questions)) as ConfigAnswers;

    const config = this.readConfig();
    if (!config) {
      this.logger.error('Failed to open config store.');
      return;
    }

    Object.entries(answers).forEach(([key, value]) => {
      if (key === 'password' || value === undefined) {
        return;
      }
      if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
        config[key] = value;
      }
    });

    // Handle password separately: hash and store if enabled, clear if disabled
    if (answers.passwordProtected && answers.password) {
      config.passwordHash = this.hashPassword(answers.password);
    } else if (!answers.passwordProtected) {
      delete config.passwordHash;
    }

    this.writeConfig(config);
    this.logger.log(chalk.green('\n✅ Configuration updated successfully.'));
  }

  async getAllStoredConfig(): Promise<BuildConfig> {
    return {
      projectName: this.getStrConfigValue('projectName'),
      homepageName: this.getStrConfigValue('homepageName'),
      rootFolder: this.getStrConfigValue('rootFolder'),
      distFolder: this.getStrConfigValue('distFolder'),
      dslCli: this.getStrConfigValue('dslCli') === 'docker' ? 'docker' : 'structurizr',
      workspaceDsl: this.getStrConfigValue('workspaceDsl'),
      embedMermaidDiagrams: this.getBoolConfigValue('embedMermaidDiagrams'),
      pdfCss: this.getStrConfigValue('pdfCss'),
      servePort: this.getNumConfigValue('servePort'),
      repoName: this.getStrConfigValue('repoName'),
      webTheme: this.getStrConfigValue('webTheme'),
      webSearch: this.getBoolConfigValue('webSearch'),
      docsifyTemplate: this.getStrConfigValue('docsifyTemplate'),
      passwordProtected: this.getBoolConfigValue('passwordProtected'),
      passwordHash: this.getStrConfigValue('passwordHash'),
      logo: this.getStrConfigValue('logo'),
      logoAlign: ((): 'left' | 'center' | 'right' => {
        const value = this.getStrConfigValue('logoAlign');
        return value === 'center' || value === 'right' ? value : 'left';
      })(),
      logoPosition: ((): 'above' | 'below' => {
        const value = this.getStrConfigValue('logoPosition');
        return value === 'below' ? 'below' : 'above';
      })(),
      serve: this.getBoolConfigValue('serve'),
      generateWebsite: this.getBoolConfigValue('generateWebsite'),
    };
  }
}
