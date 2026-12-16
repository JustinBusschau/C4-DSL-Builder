import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { CliLogger } from './cli-logger.js';
import { SafeFiles } from './safe-files.js';

export class Structurizr {
  constructor(
    private readonly logger: CliLogger = new CliLogger(Structurizr.name),
    private readonly safeFiles: SafeFiles = new SafeFiles(),
  ) {}

  async extractMermaidDiagramsFromDsl(
    dslCli: string,
    rootFolder: string,
    workspaceDsl: string,
  ): Promise<void> {
    if (dslCli === 'structurizr-cli') {
      dslCli = 'structurizr';
    }
    if (dslCli !== 'structurizr' && dslCli !== 'docker') {
      this.logger.error(`Invalid value for dslCli: ${dslCli}`);
      this.logger.log('Invalid dslCli config value. Please check your config and re-try.');
      return;
    }

    const workspacePath = path.join(rootFolder, '_dsl', workspaceDsl);
    const outputPath = path.join(rootFolder, '_diagrams');

    if (!(await this.safeFiles.pathExists(workspacePath))) {
      this.logger.error(`Workspace file not found: ${workspacePath}`);
      this.logger.log('Please make sure the DSL file exists before running this command.');
      return;
    }

    // PATH resolution is intended here - docker and structurizr are user-installed tools
    try {
      if (dslCli === 'structurizr') {
        this.logger.log('Using local structurizr...');
        const exportArgs = [
          'export',
          '-workspace',
          workspacePath,
          '-format',
          'mermaid',
          '-output',
          outputPath,
        ];
        execFileSync('structurizr', exportArgs, { stdio: 'inherit' }); // NOSONAR
      } else {
        // already validated this is either `structurizr` or `docker` - so this path can only be `docker`
        this.logger.log('Using Dockerized structurizr...');
        const pullArgs = ['pull', 'structurizr/structurizr:latest'];
        execFileSync('docker', pullArgs, { stdio: 'inherit' }); // NOSONAR

        // the container runs Linux, so in-container paths need forward slashes
        const containerWorkspacePath = workspacePath.split(path.sep).join(path.posix.sep);
        const containerOutputPath = outputPath.split(path.sep).join(path.posix.sep);
        // the hardened image runs as a nonroot user, so run as the invoking user
        // to keep the mounted data directory writable and outputs user-owned
        const userArgs =
          process.getuid && process.getgid
            ? ['--user', `${process.getuid()}:${process.getgid()}`]
            : [];

        const runArgs = [
          'run',
          '--rm',
          ...userArgs,
          '-v',
          `${process.cwd()}:/usr/local/structurizr`,
          'structurizr/structurizr',
          'export',
          '-workspace',
          containerWorkspacePath,
          '-format',
          'mermaid',
          '-output',
          containerOutputPath,
        ];
        execFileSync('docker', runArgs, { stdio: 'inherit' }); // NOSONAR
      }
    } catch (error) {
      this.logger.error('Failed to execute DSL command.', error);
    }
  }
}
