import { describe, it, expect } from 'vitest';
import { docsifyTemplate } from './docsify.template.js';
import { DocsifyOptions } from '../types/docsify-options.js';

const baseOptions: DocsifyOptions = {
  name: 'Test Project',
  repo: 'https://github.com/user/repo',
  loadSidebar: true,
  auto2top: true,
  homepage: 'Overview.md',
  stylesheet: 'https://unpkg.com/docsify/lib/themes/vue.css',
  supportSearch: true,
  mermaidConfig: {
    querySelector: '.mermaid',
  },
};

const protection = {
  salt: 'c2FsdA==',
  iterations: 600000,
  wrapIv: 'aXYxMjM0NTY3ODkw',
  wrappedDek: 'd3JhcHBlZC1kZWs=',
};

describe('docsifyTemplate', () => {
  it('generates a default template without password protection', () => {
    const html = docsifyTemplate(baseOptions);

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Test Project');
    expect(html).toContain('window.$docsify');
    expect(html).toContain('search.min.js');
    expect(html).not.toContain('__C4DSL_PASSWORD_PROTECTION__');
    expect(html).not.toContain('Password required');
    expect(html).not.toContain('sha256.min.js');
    expect(html).not.toContain('c4dslbuilder-dek');
  });

  it('generates a protected template with decrypt bootstrap and no plaintext password hash', () => {
    const html = docsifyTemplate({ ...baseOptions, passwordProtection: protection });

    expect(html).toContain('__C4DSL_PASSWORD_PROTECTION__');
    expect(html).toContain('"salt":"c2FsdA=="');
    expect(html).toContain('"iterations":600000');
    expect(html).toContain('"wrapIv":"aXYxMjM0NTY3ODkw"');
    expect(html).toContain('"wrappedDek":"d3JhcHBlZC1kZWs="');
    expect(html).toContain('Password required');
    expect(html).toContain('c4dslbuilder-dek');
    expect(html).not.toContain('sha256.min.js');
    expect(html).not.toContain('AUTH_HASH');
    expect(html).not.toContain("sessionStorage.getItem('docsify-auth')");
    expect(html).not.toContain('passwordDek');
  });

  it('loads docsify scripts only after unlock in protected mode', () => {
    const html = docsifyTemplate({ ...baseOptions, passwordProtection: protection });

    expect(html).toContain('__C4DSL_LOAD_PROTECTED_SITE__');
    expect(html).toContain("loadScript('//unpkg.com/docsify/lib/docsify.min.js')");
    expect(html).not.toContain('<script src="//unpkg.com/docsify/lib/docsify.min.js"></script>');
  });

  it('includes search in the protected loader when search is enabled', () => {
    const html = docsifyTemplate({ ...baseOptions, passwordProtection: protection });

    expect(html).toContain(
      "loadScript('//cdn.jsdelivr.net/npm/docsify/lib/plugins/search.min.js')",
    );
  });

  it('omits search plugin entirely when supportSearch is false and not protected', () => {
    const html = docsifyTemplate({ ...baseOptions, supportSearch: false });

    expect(html).not.toContain('search.min.js');
  });

  it('omits search plugin entirely when supportSearch is false and protected', () => {
    const html = docsifyTemplate({
      ...baseOptions,
      supportSearch: false,
      passwordProtection: protection,
    });

    expect(html).not.toContain('search.min.js');
    expect(html).not.toContain('searchScript');
  });

  it('includes the decrypt fetch wrapper for markdown and openapi files', () => {
    const html = docsifyTemplate({ ...baseOptions, passwordProtection: protection });

    expect(html).toContain('installFetchWrapper');
    expect(html).toContain("clean.endsWith('.md')");
    expect(html).toContain("clean.endsWith('.yaml')");
    expect(html).toContain('decryptText');
  });

  it('explains that protection is a deterrent and points to real access control', () => {
    const html = docsifyTemplate({ ...baseOptions, passwordProtection: protection });

    expect(html).toContain('client-side deterrent');
    expect(html).toContain('not secure access control');
    expect(html).toContain('Cloudflare Access');
    expect(html).toContain('Vercel Deployment Protection');
  });

  it('renders logo image when logo is provided', () => {
    const html = docsifyTemplate({ ...baseOptions, logo: '_resources/logo.png' });

    expect(html).toContain('./_resources/logo.png');
    expect(html).toContain('text-align: left');
    expect(html).toContain('max-width: 200px');
  });

  it('renders logo with center alignment when specified', () => {
    const html = docsifyTemplate({
      ...baseOptions,
      logo: '_resources/logo.png',
      logoAlign: 'center',
    });

    expect(html).toContain('text-align: center');
  });

  it('renders logo with right alignment when specified', () => {
    const html = docsifyTemplate({
      ...baseOptions,
      logo: '_resources/logo.png',
      logoAlign: 'right',
    });

    expect(html).toContain('text-align: right');
  });

  it('does not render logo when logo is not provided', () => {
    const html = docsifyTemplate(baseOptions);

    expect(html).not.toContain('Logo');
    expect(html).not.toContain('./_resources/logo.png');
  });

  it('renders static logo when logoPosition is above', () => {
    const html = docsifyTemplate({
      ...baseOptions,
      logo: '_resources/logo.png',
      logoPosition: 'above',
    });

    expect(html).toContain('./_resources/logo.png');
    expect(html).not.toContain('"plugins"');
  });

  it('does not render static logo but includes plugin when logoPosition is below', () => {
    const html = docsifyTemplate({
      ...baseOptions,
      logo: '_resources/logo.png',
      logoPosition: 'below',
      logoAlign: 'left',
    });

    expect(html).toContain('"plugins"');
    expect(html).toContain("className = 'docsify-logo'");
    expect(html).toContain('img.src = "./_resources/logo.png"');
    expect(html).not.toContain('docsify-logo" style=');
  });

  it('includes logo plugin with below position when password protection is enabled', () => {
    const html = docsifyTemplate({
      ...baseOptions,
      logo: '_resources/logo.png',
      logoPosition: 'below',
      logoAlign: 'center',
      passwordProtection: protection,
    });

    expect(html).toContain('"plugins"');
    expect(html).toContain("className = 'docsify-logo'");
  });
});
