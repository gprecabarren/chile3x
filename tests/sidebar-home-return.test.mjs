import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';

const source=path=>readFile(new URL('../'+path,import.meta.url),'utf8');

test('both sidebars put Resumen in the head and leave the homepage link in the toolbar',async()=>{
 for(const panel of ['admin','mi-cuenta']){
  const component=await source(`app/${panel}/_components.tsx`);
  const workspace=await source(panel==='admin'?'app/admin/AdminWorkspace.tsx':'app/mi-cuenta/AccountWorkspace.tsx');
  assert.match(component,/const overview = \{ href: "\/(?:admin|mi-cuenta)", label: "Resumen"/);
  assert.match(component,/overview=\{<\w+ className="panel-sidebar-summary" href=\{overview.href\}/);
  assert.match(workspace,/-sidebar-head">\{overview\}/);
  assert.doesNotMatch(component,/sidebar-return-site/);
  assert.match(workspace,/-mobile-toggle"[^\n]+\r?\n\s*<PanelSectionSearch entries=\{searchEntries\} \/>\r?\n\s*<div className="(?:admin|account)-toolbar-brand"/);
 }
 const tools=await source('app/PanelHomeLink.tsx');
 assert.match(tools,/<ActionAnchor className=\{panel \+ "-view-site"\} href="\/">/);
 assert.match(tools,/<ActionIcon name="back" \/><span>Volver a la página principal<\/span>/);
});

test('both sidebar footers omit initial avatars, enlarge identity text and compact the home-link area',async()=>{
 for(const panel of ['admin','mi-cuenta']){
  const component=await source(`app/${panel}/_components.tsx`);
  const identity=component.match(/const identity\s*=([^;]+);/)?.[1];assert.ok(identity);
  assert.doesNotMatch(identity,/sidebar-avatar|slice\(0,\s*1\)|aria-hidden="true"/);
  assert.match(identity,/<strong/);assert.match(identity,/<small/);
 }
 const css=await source('app/modern-controls.css');
 assert.match(css,/\.admin-workspace \.admin-sidebar-head,\.account-workspace \.account-sidebar-head \{ min-height:60px; padding:8px 14px; \}/);
 assert.match(css,/sidebar-identity strong \{ font-size:14px; line-height:1.5; \}/);
 assert.match(css,/sidebar-identity small \{ font-size:12px; line-height:1.5; \}/);
});

test('shared toolbar return link wraps on narrow screens and retains the icon and touch target',async()=>{
 const [base,mobile]=await Promise.all(['app/action-controls.css','app/public-mobile.css'].map(source));
 assert.match(base,/\.account-toolbar \.account-view-site \{ grid-column:4; grid-row:1; justify-self:end; \}/);
 assert.match(mobile,/\.admin-toolbar\) > :is\(\.account-view-site,\.admin-view-site\) \{[^}]*min-height:40px;[^}]*white-space:normal;[^}]*font-size:11px/);
 assert.match(mobile,/\.admin-toolbar\) > :is\(\.account-view-site,\.admin-view-site\) > \.action-icon \{[^}]*flex-basis:14px/);
});
