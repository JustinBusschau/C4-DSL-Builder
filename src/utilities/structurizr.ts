import path from 'node:path';
import { execSync } from 'node:child_process';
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
    }

    const workspacePath = path.join(rootFolder, '_dsl', workspaceDsl);
    const outputPath = path.join(rootFolder, '_diagrams');

    if (!(await this.safeFiles.pathExists(workspacePath))) {
      this.logger.error(`Workspace file not found: ${workspacePath}`);
      this.logger.log('Please make sure the DSL file exists before running this command.');
      return;
    }

    try {
      if (dslCli === 'structurizr') {
        this.logger.log('Using local structurizr...');
        execSync(
          `structurizr export -workspace ${workspacePath} -format mermaid -output ${outputPath}`,
          { stdio: 'inherit' },
        );
      } else {
        // already validated this is either `structurizr` or `docker` - so this path can only be `docker`
        this.logger.log('Using Dockerized structurizr...');
        execSync('docker pull structurizr/structurizr:latest', { stdio: 'inherit' });

        // the container runs Linux, so in-container paths need forward slashes
        const containerWorkspacePath = workspacePath.split(path.sep).join(path.posix.sep);
        const containerOutputPath = outputPath.split(path.sep).join(path.posix.sep);
        // the hardened image runs as a nonroot user, so run as the invoking user
        // to keep the mounted data directory writable and outputs user-owned
        const userFlag =
          process.getuid && process.getgid ? ` --user ${process.getuid()}:${process.getgid()}` : '';

        execSync(
          `docker run --rm${userFlag} -v ${process.cwd()}:/usr/local/structurizr structurizr/structurizr export -workspace ${containerWorkspacePath} -format mermaid -output ${containerOutputPath}`,
          { stdio: 'inherit' },
        );
      }
    } catch (error) {
      this.logger.error('Failed to execute DSL command.', error);
    }
  }
}
