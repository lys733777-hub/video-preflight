// SPDX-License-Identifier: AGPL-3.0-or-later
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, renameSync, mkdtempSync, rmSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const source = name => readFileSync(join(root,'src',name),'utf8').replace(/\r\n?/g,'\n');
const rules = source('rules.js'), app = source('app.js'), css = source('style.css');
const hash = text => "'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const csp = [
  "default-src 'none'", "base-uri 'none'", "connect-src 'none'", "object-src 'none'",
  "form-action 'none'", "frame-src 'none'", "worker-src 'none'", "img-src 'none'",
  'script-src '+hash(rules)+' '+hash(app), 'style-src '+hash(css)
].join('; ');
const art = source('art.svg');
const template = source('page.html');
const parts = { CSS:css, CSP:csp, RULES:rules, APP:app, ART:art };
for (const key of Object.keys(parts)) {
  if (template.split('@@'+key+'@@').length !== 2) throw new Error('Missing or duplicate template slot: '+key);
}
if (template.indexOf('@@CSP@@') > template.indexOf('<script') ||
    !template.includes('<meta http-equiv="Content-Security-Policy" content="@@CSP@@">') ||
    template.indexOf('@@CSP@@') > template.indexOf('@@CSS@@') ||
    !template.includes('<style>@@CSS@@</style>') ||
    !template.includes('<script>@@RULES@@</script>') ||
    !template.includes('<script>@@APP@@</script>')) throw new Error('Unsafe template structure');
if ([rules,app].some(t=>/<[/]script/i.test(t)) || /<[/]style/i.test(css)) throw new Error('Embedded closing tag');
if ((template.match(/<script\b/gi) || []).length !== 2 ||
    (template.match(/<[/]script\s*>/gi) || []).length !== 2 ||
    (template.match(/<style\b/gi) || []).length !== 1 ||
    (template.match(/<[/]style\s*>/gi) || []).length !== 1 ||
    /[\s/]on[a-z]+\s*=/i.test(template) ||
    (template.match(/Content-Security-Policy/gi) || []).length !== 1) {
  throw new Error('Unexpected inline behavior');
}
const markup = template + art;
if (/<(?:iframe|embed|object|link|img|image|audio|video|source|base|form|foreignObject)\b/i.test(markup) ||
    /\s(?:src|srcset|action|poster|ping)\s*=/i.test(markup) ||
    /\bhref\s*=\s*(?!["']#[\w.-]+["'])/i.test(markup) ||
    /@import|url\(\s*(?!#[\w.-]+\))/i.test(markup+css) ||
    /<script|<style|\son\w+\s*=/i.test(art)) throw new Error('Only embedded local resources allowed');
const html = template.replace(/@@([A-Z]+)@@/g, (_, key) => {
  if (!Object.hasOwn(parts,key)) throw new Error('Unknown template slot');
  return parts[key];
});
if (process.argv.includes('--check')) {
  if (readFileSync(join(root,'index.html'),'utf8')!==html) throw new Error('Run node build.mjs to refresh index.html');
} else {
  const tmp = mkdtempSync(join(root,'.render-'));
  try {
    writeFileSync(join(tmp,'index.html'),html,{flag:'wx'});
    renameSync(join(tmp,'index.html'),join(root,'index.html'));
  } finally { rmSync(tmp,{recursive:true}); }
}
