export type MermaidConfig = {
  querySelector: string;
};

export type PasswordProtection = {
  salt: string;
  iterations: number;
  wrapIv: string;
  wrappedDek: string;
};

export type DocsifyOptions = {
  name: string;
  repo: string;
  loadSidebar: boolean;
  auto2top: boolean;
  homepage: string;
  stylesheet: string;
  supportSearch: boolean;
  mermaidConfig: MermaidConfig;
  passwordProtection?: PasswordProtection;
  logo?: string;
  logoAlign?: 'left' | 'center' | 'right';
  logoPosition?: 'above' | 'below';
};
