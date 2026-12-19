# Overview

C4-DSL-Builder is a lightweight nodejs cli tool for building, maintaining and sharing a software
architecture project using a combination of code and Markdown.

This was _heavily_ influenced by [c4builder](https://adrianvlupu.github.io/C4-Builder/).

The idea is that **developers** can use a combination of diagrams as text and simple markdown to
design and document software architecture. When combined with **git** this allows for changes to be
tracked and as an added bonus you get all the other advantages that you would expect from a well
curated codebase - from pull requests, branching, collaboration and so much more.

The project relies on the following:

- [Mermaid](https://mermaid.js.org/intro/) lets you create diagrams and visualizations using text
and code.
- [Markdown](https://guides.github.com/features/mastering-markdown/) creates rich text documents
from plain text.
- [C4Model](https://c4model.com/) for visualising software architecture
- [Structurizr DSL](https://structurizr.com/dsl) provides a way to define a software architecture
model based on C4.
- [Docsify](https://docsify.js.org/) magical documentation site generator.

# Getting started

## Installation

Install globally ising npm.

```bash
npm i -g c4dslbuilder
```

## Create a Project

The easiest way to get started is with the _new project_ template.

```bash
c4dslbuilder new
```

You will be prompted for a project name - which must be at least two characters long and be a valid
file name - and then choose one of three templates:

- **Sample project** - copies the example documents and the folder scaffolding.
- **Clean start** - copies only the folder scaffolding (`_dsl`, `_resources`, `_decisions`, etc.),
  without any example documents.
- **Empty project** - creates just the project folder and minimal configuration, so you can create
  the folder structure yourself.

You will then be prompted to configure the new project straight away.

## Configure your project

```bash
c4dslbuilder config
```

You will be prompted to configure your project. Running `c4dslbuilder new` does this automatically for
a new project; run `c4dslbuilder config` at any time to change the settings of an existing project.
The template choice is only offered during `new`, so re-running `config` never removes your documents.
See below for more information on the various configuration items.

- **Project name**
  
  **default**: The name you provided when you ran the `new` command.

  This is the name of the project. This will also be used as the top-level name for any documents
  built by c4dslbuilder.

- **Homepage name**
  
  **default**: "Overview"

  This is the name of your home page - the starting point for any documentation created.

- **Root folder**
  
  **default**: `src`

  The folder where your source documents are stored.

- **Destination folder**
  
  **default**: `docs`

  This is where generated files will be saved.

- **Embed Mermaid diagrams**
  
  **default**: `true`

  Whether or not to embed mermaid code blocks in the generated documents.

  Setting this to `true` will embed mermaid documents as code blocks in the generated documents.
  This  works very well when your target environment supports native mermaid rendering.

  Setting this to `false` will convert all mermaid documents (both `.mmd` files linked from your
  source documents as well as mermaid code blocks) to svg images. This option works well if your
  target environment does not natively support mermaid.

- **Structurizr CLI**
  
  **default**: `structurizr-cli`

  See [the Structurizr CLI documentation](https://docs.structurizr.com/cli/installation) for
  further detail. You can either install the native CLI for your platform (using something
  like [homebrew](https://brew.sh/), [scoop](https://scoop.sh/), or similar), or use the docker
  CLI container if you have docker installed.
  
  Use `structurizr-cli` if you have the native CLI installed and can use `structurizr-cli`
  on your command line, or `docker` if you have docker installed and can run docker commands
  from your command line.

- **DSL Workspace**
  
  **default**: `workspace.dsl`

  The file where the CLI should look for diagrams to export. This can be any compatible file
  but it must be in the `src/_dsl` folder. Generated diagrams will be placed in the
  `src/_diagrams` folder.

- **PDF CSS**
  
  **default**: `_resources/pdf.css`

  A CSS file to add some style to your PDF.

- **Port Number**
  
  **default**: `3030`

  The port to serve the docsify site on. If the provided port number is not available,
  c4dslbuilder will incrementally try new ports until an available port is found.

- **Repository URL**
  
  **default**: none

  If included this will add a link to the repo on the generated docsify site. Useful if you want to
  link to your architecture or software repository.

- **Docsify theme**
  
  **default**: `https://unpkg.com/docsify/lib/themes/vue.css`

  A theme for your docsify site. Have a look at
  [this list](https://github.com/docsifyjs/awesome-docsify?tab=readme-ov-file#themes) for some great
  themes.

- **Enable web search**
  
  **default**: `true`

  Whether or not to enable search for your generated docsify site.

- **Logo**
  
  **default**: none

  A path (relative to `rootFolder`) to a logo image that will be displayed on the generated docsify
  site.

- **Logo alignment**
  
  **default**: `left`

  When a logo is configured, this controls the horizontal alignment. Options are `left`, `center`, or
  `right`.

- **Logo position**
  
  **default**: `above`

  When a logo is configured, this controls whether the logo appears `above` the document title or
  `below` it.

- **Password protected**
  
  **default**: `false`

  When enabled, C4-DSL-Builder encrypts the generated documentation content (Markdown pages, the sidebar, and the OpenAPI spec when present) with a key derived from the password you set during `config`. The generated site prompts for the password in the browser and decrypts the content before Docsify renders it. This blocks casual snooping and direct-link access to those content files, and it does not need a backend.

  This is a deterrent, not secure access control. A determined person who has the published files may still be able to recover the content (for example by offline password guessing, or by copying the content after it has been unlocked in the browser). Images and logos are not encrypted, so direct links to image files remain readable. The password protection key material is stored in the local `.c4dslbuilder` config file (which is gitignored), so a protected build needs that local config to be present.

  If you need real access control, put the hosted site behind an authenticating layer. See [Hosting with real access control](#hosting-with-real-access-control).

- **Docsify template**
  
  **default**: none

  If you wish to override the built-in docsify template - in order to add your own plugins,
  extensions, or modifications - set this to be the full path to the file containing your template
  function.

  Your function should take the following form:

  ```javascript
  export function docsifyTemplate(options) {
    return `<!DOCTYPE html>...</html>`;
  }
  ```

  The `options` object takes the form:

  ```javascript
  export type DocsifyOptions = {
    name: string;
    repo: string;
    loadSidebar: boolean;
    auto2top: boolean;
    homepage: string;
    stylesheet: string;
    supportSearch: boolean;
    mermaidConfig: MermaidConfig;
    passwordProtection?: {
      salt: string;
      iterations: number;
      wrapIv: string;
      wrappedDek: string;
    };
    logo?: string;
    logoAlign?: 'left' | 'center' | 'right';
    logoPosition?: 'above' | 'below';
  };
  ```

  When `passwordProtection` is present, the generated site uses those public parameters to derive a key from the password entered in the browser and decrypt the protected content. The raw decryption key is not included in the generated site.

  The default template is implemented in `src/assets/docsify.template.ts`. A custom template should return a complete HTML document and, if you want password protection to work, handle the `passwordProtection` option rather than assuming content is always plaintext.

# Available commands

## `new`

Create a new project folder, with example files and minimal config, in the current folder, then
immediately prompt for the project configuration.

```bash
⇒  c4dslbuilder new
   ____ _  _         ____  ____  _          ____        _ _     _           
  / ___| || |       |  _ \/ ___|| |        | __ ) _   _(_) | __| | ___ _ __ 
 | |   | || |_ _____| | | \___ \| |   _____|  _ \| | | | | |/ _` |/ _ \ '__|
 | |___|__   _|_____| |_| |___) | |__|_____| |_) | |_| | | | (_| |  __/ |   
  \____|  |_|       |____/|____/|_____|    |____/ \__,_|_|_|\__,_|\___|_|   
                                                                            
Version 0.0.1

Enhance your C4 Modelling


✔ Enter your project name: Example

✅ Project 'Example' created successfully.
Generating new configuration ...
Configure your project settings:

✔ Project name: Example
✔ Homepage name: Overview
✔ Root folder: src
✔ Destination folder: docs
...

✅ Configuration updated successfully.
   ____ _  _         ____  ____  _          ____        _ _     _           
  / ___| || |       |  _ \/ ___|| |        | __ ) _   _(_) | __| | ___ _ __ 
 | |   | || |_ _____| | | \___ \| |   _____|  _ \| | | | | |/ _` |/ _ \ '__|
 | |___|__   _|_____| |_| |___) | |__|_____| |_) | |_| | | | (_| |  __/ |   
  \____|  |_|       |____/|____/|_____|    |____/ \__,_|_|_|\__,_|\___|_|   
                                                                            
Version 0.0.1

Next steps:
  cd Example

⇒
```

## `config`

Called without options, this will prompt you for all config values you need to configure before
using the `dsl`, `md`, `pdf`, or `site` commands. The various options are explained in detail
above.

```bash
⇒  c4dslbuilder config
Generating new configuration ...
Configure your project settings:

✔ Project name: Example
✔ Homepage name: Overview
✔ Root folder: src
✔ Destination folder: docs
✔ Embed Mermaid diagrams? (Set this to NO / false to replace mermaid diagrams with a link to an image) Yes
✔ Which Structurizr CLI would you prefer to use: structurizr-cli
✔ Where should the Structurizr CLI start looking when exporting diagrams: workspace.dsl
✔ PDF CSS file path: _resources/pdf.css
✔ Port number: 3030
✔ Repository URL: 
✔ Website Docsify theme (URL): https://unpkg.com/docsify/lib/themes/vue.css
✔ Enable website search? Yes
✔ Local path to a custom Docsify template: 

✅ Configuration updated successfully.
                                                                                                                                                                                                                                                                         
⇒
```

Use the `--list` option to list current configuration settings:

```bash
⇒  c4dslbuilder config --list
Listing current configuration ...
Current Configuration

Project name                             : Example
Homepage Name                            : Overview
Root Folder                              : src
Destination Folder                       : docs
Structurizr DSL CLI to use               : structurizr-cli
Where Structurizr starts looking for diagrams to extract : workspace.dsl
Embed Mermaid diagrams?                  : Yes
PDF CSS                                  : _resources/pdf.css
Port Number                              : 3030
Repo URL                                 : Not set
Docsify stylesheet                       : https://unpkg.com/docsify/lib/themes/vue.css
Enable website search                    : Yes
Docsify template                         : Not set
⇒
```

Use the `--reset` option to reset to minimal config:

```bash
⇒  c4dslbuilder config --reset
Resetting current configuration ...
✅ Configuration has been reset for project Example.
⇒
```

> :bulb: **NOTE:** After using `--reset`, you **_must_** run `c4dslbuilder config`, or manually
edit the config file before running the `dsl`, `md`, `pdf`, or `site` commands.

## `dsl`

Extract mermaid documents from your Structurizr DSL.

```bash
⇒  c4dslbuilder dsl           
Extracting Mermaid diagrams from DSL ...
Using local structurizr-cli...
Exporting workspace from src/_dsl/workspace.dsl
 - exporting with MermaidDiagramExporter
 - writing src/_diagrams/structurizr-Components.mmd
 - finished
⇒
```

## `md`

Compile your source markdown and diagrams into a single shareable Markdown document.

```bash
⇒  c4dslbuilder md 
Generating Markdown ...

Building MD documentation in ./docs
Parsed 4 folders.


Markdown documentation generated successfully!
⇒
```

## `pdf`

Compile your source markdown and diagrams into a single, even more shareable, PDF document.

```bash
⇒  c4dslbuilder pdf
Generating PDF ...

Building PDF documentation in ./docs
Parsed 4 folders.

PDF documentation generated successfully!
⇒
```

## `site`

Compile your source markdown and diagrams into a docsify site.

```bash
⇒  c4dslbuilder site
Generating docsify site ...
Serving docsify site

Building SITE documentation in ./docs
Parsed 4 folders.

SITE documentation generated successfully!
Serving docs at http://localhost:3030
```

Use with the `--no-serve` option to have the docsify site generated, but not start the local web
server:

```bash
⇒  c4dslbuilder site --no-serve
Generating docsify site ...
Building docsify site [no serve]

Building SITE documentation in ./docs
Parsed 4 folders.

SITE documentation generated successfully!
⇒
```

Use with the `--port <portNum>` option to temporarily override the port setting.

**_Note:_** This will not change the port setting in your project config.

Use with the `--clean` option to clean the target folder before building.

Use with the `--watch` option to watch for changes and automatically rebuild the site. This also
watches the Structurizr DSL workspace and regenerates diagrams when the DSL changes:

```bash
⇒  c4dslbuilder site --watch
```

# OpenAPI / Swagger UI

If you place a `.yml` or `.yaml` file containing a valid OpenAPI or Swagger spec in the root of your
`src` folder, or in a magic `API` folder beneath it (for example `src/API/openapi.yml`; the folder
name is case-insensitive), `c4dslbuilder site` will automatically:

- Copy the spec into the root of the generated site (`dist`), using its original filename
- Generate a `openapi.html` page powered by [Swagger UI](https://swagger.io/tools/swagger-ui/)
- Add an **OpenAPI** link to the docsify sidebar

No configuration is required — the spec is auto-detected by checking for `openapi:` or `swagger:`
on the first line that is not blank or a `#` comment. The root folder is searched first, so a spec
in `src` takes precedence over one in `src/API`; otherwise the first matching file found wins.

# Troubleshooting

If you need to see more verbose output to troubleshoot, use the `LOG_LEVEL` environment variable.

You can set it to any of the following (from most to least verbose):

- `debug`
- `info`
- `warn`
- `error`
- `log`


---

# Planned improvements

> :triangular_flag_on_post: **Help wanted**
>
> The items in this section will make this tool significantly better, so if you're wondering where
> you can help out, start here :index_pointing_at_the_viewer:

- [ ] See if we can improve the caching even more
- [ ] Extend caching to the Markdown, PDF and DSL processing
- [ ] Improve DI for easier testing, and to make extending features simpler
- [ ] Clear separation of CLI command and behavior logic
- [ ] Move static server (`serveStaticSite`) into it's own utility class

- [x] If the `webTheme` setting points to a local file, copy that from `rootFolder` to `destFolder` and preserve
      relative path

---

## Hosting with real access control

Password protection in C4-DSL-Builder is a deterrent. It encrypts the published documentation content to block casual snooping and direct-link access, but it does not provide real access control. If you need to restrict who can access the site, use an access control layer provided by your host or proxy.

### GitHub Pages

GitHub Pages does not provide built-in password protection for published pages. Common options are:

- Put the site behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) in front of a custom domain. Cloudflare Access can require an identity check before serving the site.
- Host the site on a platform that provides access control (for example Vercel or Netlify) instead of GitHub Pages.

GitHub Pages documentation: [About GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages).

### Vercel

Vercel provides [Deployment Protection](https://vercel.com/docs/security/deployment-protection), including Password Protection, Vercel Authentication, and Trusted IPs. Availability depends on your Vercel plan.

- [Password Protection](https://vercel.com/docs/security/deployment-protection/methods-to-protect-deployments/password-protection)
- [Deployment Protection overview](https://vercel.com/docs/security/deployment-protection)

### Netlify

Netlify provides access control options for sites and deploys, including password protection and team-based access, depending on plan.

- [Site protection and access control](https://docs.netlify.com/security/secure-access-to-sites/site-protection/)

### Cloudflare Access

Cloudflare Access can protect a static site (including a site hosted elsewhere) by placing Cloudflare in front of it and requiring users to authenticate before they can reach the application.

- [Add a self-hosted public application](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/)

### Basic auth (self-hosted)

If you host the static files yourself (for example behind nginx, Apache, or Caddy), HTTP basic auth provides a real server-side access boundary. Configure it in your web server or reverse proxy.

- [nginx: Restricting Access with HTTP Basic Authentication](https://docs.nginx.com/nginx/admin-guide/security-controls/configuring-http-basic-authentication/)
- [Apache: Authentication and Authorization](https://httpd.apache.org/docs/current/howto/auth.html)

# Changelog

- **v0.3.3**
  - Password crypto improvements

- **v0.3.2**
  - Correct some render issues in docsify.

- **v0.3.1**
  - Dependency updates

- **v0.3.0**
  - Switch to `structurizr/structurizr` docker image and new `.war`-file based CLI

- **v0.2.10**
  - Skip empty and comment lines in YAML scans

- **v0.2.9**
  - Allow OpenAPI `.yaml` files to be placed in an `API` folder under the root folder

- **v0.2.8**
  - Fix: Sidebar homepage link generation error

- **v0.2.7**
  - Restructure config approach to be more flexible and easier to maintain

- **v0.2.6**
  - Remove the second setup step. `new` now also includes a configuration pass, so no need to call `config` separately.

- **v0.2.5**
  - Fix: Ensure sidebar is generated correctly when using `site --watch`

- **v0.2.4**
  - Fix: Ensure server port is correctly shown when using `serve -w`

- **v0.2.3**
  - Add option to create a clean project without example files from the `new` command
  - Replace endless console logs with a structured terminal UI for watch mode featuring a scrolling activity log, fixed status section, and keyboard controls

- **v0.2.2**
  - Sonarqube: maintainability improvements

- **v0.2.1**
  - Added a fix to correctly order files and folders in the generated docsify site

- **v0.2.0**
  - **Minor release**
  - Added OpenAPI/Swagger UI support — auto-detected from `.yml`/`.yaml` files in `src`
  - Added logo support with configurable alignment (`left`, `center`, `right`) and position (`above`,
    `below`)
  - Added password protection for generated docsify sites
  - Improved PDF CSS with better page breaks, print-optimised font sizes, and running headers
  - Fixed `site --watch` to correctly rebuild diagrams and the site when the DSL workspace changes
  - Watch mode now clears the cache on `--clean` builds

- **v0.1.9**
  - Update documentation after recent feature improvements

- **v0.1.8**
  - Add swagger UI for OpenAPI specs

- **v0.1.7**
  - Improve rebuild on file save - include cache cleanup and rebuild when DSL changes

- **v0.1.6**
  - Improve PDF generation

- **v0.1.5**
  - Add decisions / adr support

- **v0.1.4**
  - Add support and config for an optional client logo

- **v0.1.3**
  - Add password protection option - simple hash password protection

- **v0.1.2**
  - Ensure the template folder contents is included in the package (:bug: src folder was missing)

- **v0.1.1**
  - Add support for AI assistants using the single AI_INSTRUCTIONS file and symlink for cursor

- **v0.1.0**
  - **Minor release**
  - This is a release to bump to minor version `0.1.0`.
  - Zooming of mermaid documents in the Docsify output is now possible

- **v0.0.9**
  - Exclure links to `.md` files from the links should not be compiled' rule for site building.

- **v0.0.8**
  - :bug: Some of the code changes in v0.0.7 were not published to npm correctly.

- **v0.0.7**
  - :bug: Do not force svg when generating docsify site

- **v0.0.6**
  - Add mermaid support to the docsify template.

- **v0.0.5**
  - If the `webTheme` setting points to a local file, copy that from `rootFolder` to `destFolder` and preserve relative
    path

- **v0.0.4**
  - Bump `vite` to v6.3.4

- **v0.0.3**
  - Add a `clean` option to the `site` command so that we only clean up the target folder when
    explicitly asked to.

- **v0.0.2**
  - Add the CacheManager to reduce repeat processing of unchanged source files.

- **v0.0.1**
  - Initial build