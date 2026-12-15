import { DocsifyOptions } from '../types/docsify-options.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeLogoAlign(value: DocsifyOptions['logoAlign']): 'left' | 'center' | 'right' {
  if (value === 'center' || value === 'right') {
    return value;
  }
  return 'left';
}

function buildDocsifyConfig(options: DocsifyOptions): string {
  const plugins: string[] = [];

  if (options.logo && options.logoPosition === 'below') {
    const logoSrc = JSON.stringify(`./${options.logo}`);
    const logoAlign = JSON.stringify(safeLogoAlign(options.logoAlign));
    plugins.push(`function(hook) {
      hook.doneEach(function() {
        var h1 = document.querySelector('article h1, .markdown-section h1, #main h1');
        if (h1 && !h1.nextElementSibling?.classList?.contains('docsify-logo')) {
          var logoDiv = document.createElement('div');
          logoDiv.className = 'docsify-logo';
          logoDiv.style.textAlign = ${logoAlign};
          logoDiv.style.padding = '10px';
          var img = document.createElement('img');
          img.src = ${logoSrc};
          img.alt = 'Logo';
          img.style.maxWidth = '200px';
          logoDiv.appendChild(img);
          h1.parentNode.insertBefore(logoDiv, h1.nextSibling);
        }
      });
    }`);
  }

  const pluginEntry = plugins.length ? `,\n  "plugins": [${plugins.join(', ')}]` : '';

  if (options.authHash) {
    return `{
  "name": ${JSON.stringify(options.name)},
  "repo": ${JSON.stringify(options.repo)},
  "loadSidebar": ${options.loadSidebar},
  "auto2top": ${options.auto2top},
  "homepage": ${JSON.stringify(options.homepage)},
  "stylesheet": ${JSON.stringify(options.stylesheet)},
  "supportSearch": sessionStorage.getItem('docsify-auth') === AUTH_HASH,
  "mermaidConfig": {
    "querySelector": ".mermaid"
  }${pluginEntry}
}`;
  }

  return `{
  "name": ${JSON.stringify(options.name)},
  "repo": ${JSON.stringify(options.repo)},
  "loadSidebar": ${options.loadSidebar},
  "auto2top": ${options.auto2top},
  "homepage": ${JSON.stringify(options.homepage)},
  "stylesheet": ${JSON.stringify(options.stylesheet)},
  "supportSearch": ${options.supportSearch},
  "mermaidConfig": {
    "querySelector": ".mermaid"
  }${pluginEntry}
}`;
}

export function docsifyTemplate(options: DocsifyOptions) {
  const authScript = options.authHash
    ? `<script>
      // Define auth hash once at script level
      const AUTH_HASH = ${JSON.stringify(options.authHash)};
      </script>
      <script src="https://cdn.jsdelivr.net/npm/js-sha256@0.9.0/build/sha256.min.js"></script>
      <script>
      (function() {
          const stored = sessionStorage.getItem('docsify-auth');

          if (stored !== AUTH_HASH) {
              document.body.innerHTML = \`
                  <div style="display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;">
                      <div>
                          <h2>Password Required</h2>
                          <p style="color:#555;max-width:28rem;">This is a simple client-side deterrent, not secure access control. The content is still included in the generated site.</p>
                          <input type="password" id="pwd" placeholder="Enter password" onkeypress="handleKeyPress(event)">
                          <button onclick="check()">Submit</button>
                          <div id="msg" style="color:red"></div>
                      </div>
                  </div>
              \`;
              window.handleKeyPress = function(event) {
                  if (event.key === 'Enter') {
                      check();
                  }
              };
              window.check = function() {
                  const pwd = document.getElementById('pwd').value;
                  if (sha256(pwd) === AUTH_HASH) {
                      sessionStorage.setItem('docsify-auth', AUTH_HASH);
                      window.location.reload();
                  } else {
                      document.getElementById('msg').textContent = 'Wrong password';
                  }
              };
              return;
          }
      })();
      </script>`
    : '';

  let searchScript = '';
  if (options.supportSearch) {
    if (options.authHash) {
      searchScript = `<script>
      if (sessionStorage.getItem('docsify-auth') === AUTH_HASH) {
          const searchScript = document.createElement('script');
          searchScript.src = '//cdn.jsdelivr.net/npm/docsify/lib/plugins/search.min.js';
          document.head.appendChild(searchScript);
      }
      </script>`;
    } else {
      searchScript = `<script src="//cdn.jsdelivr.net/npm/docsify/lib/plugins/search.min.js"></script>`;
    }
  }

  const logoHtml =
    options.logo && options.logoPosition !== 'below'
      ? `<div style="text-align: ${safeLogoAlign(options.logoAlign)}; padding: 10px;">
      <img src="./${escapeHtml(options.logo)}" alt="Logo" style="max-width: 200px;" />
    </div>`
      : '';

  return `<!DOCTYPE html>
  <html lang="en">

  <head>
      <meta charset="UTF-8">
      <title>${escapeHtml(options.name)}</title>
      <meta http-equiv="X-UA-Compatible" content="IE=edge,chrome=1" />
      <meta name="description" content="Description">
      <meta name="viewport"
      content="width=device-width, user-scalable=no, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0">
      <link rel="stylesheet" href="${escapeHtml(options.stylesheet)}">
  </head>

  <body>
      ${authScript}
      ${logoHtml}
      <div id="app"></div>
      <script>
      window.$docsify = ${buildDocsifyConfig(options)};
      </script>
      <script src="//unpkg.com/docsify/lib/docsify.min.js"></script>
      <script src="//cdn.jsdelivr.net/npm/d3@7"></script>
      <script type="module">
          import mermaid from "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs";
          mermaid.initialize({ startOnLoad: true });
          window.mermaid = mermaid;
      </script>
      <script src="//unpkg.com/docsify-mermaid@2.0.1/dist/docsify-mermaid.js"></script>
      <script src="//unpkg.com/docsify-mermaid-zoom/dist/docsify-mermaid-zoom.js"></script>
      <script src="//cdn.jsdelivr.net/npm/docsify/lib/plugins/zoom-image.min.js"></script>
      ${searchScript}
  </body>

  </html>`;
}
