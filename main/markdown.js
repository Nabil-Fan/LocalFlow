'use strict';
// Serializer dokumen TipTap (JSON) -> Markdown, tanpa dependensi.
function inline(nodes) {
  return (nodes || []).map((n) => {
    if (n.type === 'hardBreak') return '  \n';
    if (n.type === 'image') return `![${(n.attrs && n.attrs.alt) || ''}](assets/${assetName(n.attrs && n.attrs.src)})`;
    if (n.type !== 'text') return inline(n.content);
    let t = n.text || '';
    for (const m of n.marks || []) {
      if (m.type === 'code') t = '`' + t + '`';
      else if (m.type === 'bold') t = `**${t}**`;
      else if (m.type === 'italic') t = `*${t}*`;
      else if (m.type === 'strike') t = `~~${t}~~`;
      else if (m.type === 'link') t = `[${t}](${(m.attrs && m.attrs.href) || ''})`;
    }
    return t;
  }).join('');
}
function assetName(src) { return String(src || '').split('/').pop(); }
function indent(s, pre) { return s.split('\n').map((l) => (l ? pre + l : l)).join('\n'); }

function block(n, ctx = {}) {
  switch (n.type) {
    case 'paragraph': return inline(n.content);
    case 'heading': return '#'.repeat((n.attrs && n.attrs.level) || 1) + ' ' + inline(n.content);
    case 'horizontalRule': return '---';
    case 'codeBlock': return '```' + ((n.attrs && n.attrs.language) || '') + '\n' + inline(n.content) + '\n```';
    case 'blockquote': return indent(blocks(n.content), '> ');
    case 'callout': return indent(((n.attrs && n.attrs.icon) || '💡') + ' ' + blocks(n.content).replace(/\n\n/g, '\n'), '> ');
    case 'image': return inline([n]);
    case 'bulletList': return (n.content || []).map((li) => listItem(li, '- ')).join('\n');
    case 'orderedList': return (n.content || []).map((li, i) => listItem(li, `${i + 1}. `)).join('\n');
    case 'taskList': return (n.content || []).map((li) => listItem(li, `- [${li.attrs && li.attrs.checked ? 'x' : ' '}] `)).join('\n');
    case 'details': {
      const sum = (n.content || []).find((c) => c.type === 'detailsSummary');
      const body = (n.content || []).find((c) => c.type === 'detailsContent');
      return `<details>\n<summary>${inline(sum && sum.content)}</summary>\n\n${blocks(body && body.content)}\n\n</details>`;
    }
    case 'table': {
      const rows = (n.content || []).map((r) => (r.content || []).map((c) => blocks(c.content).replace(/\n+/g, ' ').replace(/\|/g, '\\|')));
      if (!rows.length) return '';
      const w = Math.max(...rows.map((r) => r.length));
      const line = (r) => '| ' + Array.from({ length: w }, (_, i) => r[i] || '').join(' | ') + ' |';
      return [line(rows[0]), '|' + ' --- |'.repeat(w), ...rows.slice(1).map(line)].join('\n');
    }
    default: return n.content ? blocks(n.content) : '';
  }
}
function listItem(li, marker) {
  const kids = li.content || [];
  const first = kids[0] ? block(kids[0]) : '';
  const rest = kids.slice(1).map((k) => indent(block(k), '  ')).join('\n');
  return marker + first.replace(/\n/g, '\n  ') + (rest ? '\n' + rest : '');
}
function blocks(nodes) { return (nodes || []).map((n) => block(n)).filter((s) => s !== undefined).join('\n\n'); }

function docToMarkdown(doc, title, icon) {
  const head = title ? `# ${icon ? icon + ' ' : ''}${title}\n\n` : '';
  return head + blocks(doc && doc.content) + '\n';
}
module.exports = { docToMarkdown };
