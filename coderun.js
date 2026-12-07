#!/usr/bin/env node

'use strict';

const fs = require('fs');
const https = require('https');
const path = require('path');

const MAX_RESPONSE_SIZE = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

function decodeHtmlEntities(value) {
  const namedEntities = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: ' ',
    quot: '"',
    le: '≤',
    ge: '≥',
  };

  return value
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, code) => {
      if (code[0] === '#') {
        const isHex = code[1].toLowerCase() === 'x';
        const number = parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
        return Number.isFinite(number) ? String.fromCodePoint(number) : entity;
      }

      return namedEntities[code.toLowerCase()] || entity;
    })
    .replace(/\u00a0/g, ' ');
}

function replaceElementsByClass(html, tagName, className, replace) {
  const openingTag = new RegExp(
    `<${tagName}\\b(?=[^>]*\\bclass="(?:[^"]*\\s)?${className}(?:\\s|\\u0022))[^>]*>`,
    'ig'
  );
  const output = [];
  let cursor = 0;
  let match;

  while ((match = openingTag.exec(html))) {
    const tags = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'ig');
    tags.lastIndex = openingTag.lastIndex;
    let depth = 1;
    let tagMatch;

    while ((tagMatch = tags.exec(html))) {
      if (tagMatch[0][1] === '/') {
        depth--;
        if (depth === 0) {
          output.push(html.slice(cursor, match.index));
          output.push(replace(html.slice(match.index, tags.lastIndex)));
          cursor = tags.lastIndex;
          openingTag.lastIndex = cursor;
          break;
        }
      } else if (!/\/>$/.test(tagMatch[0])) {
        depth++;
      }
    }

    if (depth !== 0) {
      break;
    }
  }

  output.push(html.slice(cursor));
  return output.join('');
}

function htmlToText(html) {
  return decodeHtmlEntities(
    replaceElementsByClass(html.replace(/\r?\n\s*/g, ' '), 'span', 'katex', element => {
      const annotation = element.match(/<annotation\b[^>]*>([\s\S]*?)<\/annotation\s*>/i);
      return annotation ? annotation[1] : '';
    })
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
      .replace(/<br\b[^>]*>/gi, '\n')
      .replace(/<\/(?:p|li|h[1-6]|pre|div|dt|dd)\s*>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, '')
  )
    .split(/\r?\n/)
    .map(line => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function extractSection(html, tagName, startIndex) {
  const openingTag = new RegExp(`<${tagName}\\b[^>]*>`, 'ig');
  openingTag.lastIndex = startIndex;
  const openingMatch = openingTag.exec(html);

  if (!openingMatch) {
    return null;
  }

  const tags = new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'ig');
  tags.lastIndex = openingTag.lastIndex;
  let depth = 1;
  let match;

  while ((match = tags.exec(html))) {
    if (match[0][1] === '/') {
      depth--;
      if (depth === 0) {
        return {
          start: openingMatch.index,
          end: tags.lastIndex,
          html: html.slice(openingTag.lastIndex, match.index),
        };
      }
    } else if (!/\/>$/.test(match[0])) {
      depth++;
    }
  }

  return null;
}

function extractDescription(html) {
  const titleMatch = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i);
  const title = titleMatch ? htmlToText(titleMatch[1]) : '';
  const sectionPattern = /<section\b[^>]*class="[^"]*DescriptionSection_Root[^"]*"[^>]*>/gi;
  const sections = [];
  let match;

  while ((match = sectionPattern.exec(html))) {
    const section = extractSection(html, 'section', match.index);
    if (!section) {
      break;
    }

    const headingMatch = section.html.match(/<h2\b[^>]*>([\s\S]*?)<\/h2\s*>/i);
    const heading = headingMatch ? htmlToText(headingMatch[1]) : '';
    const body = section.html.replace(/<h2\b[^>]*>[\s\S]*?<\/h2\s*>/i, '');
    const text = htmlToText(body);

    if (text) {
      sections.push(heading ? `${heading}\n${text}` : text);
    }
    sectionPattern.lastIndex = section.end;
  }

  if (!title || sections.length === 0) {
    throw new Error('Не удалось найти описание задачи в HTML страницы.');
  }

  return { title, sections };
}

function extractExamples(html) {
  const examplesHeading = html.search(/<h2\b[^>]*>\s*Примеры\s*<\/h2\s*>/i);
  if (examplesHeading === -1) {
    throw new Error('На странице не найден раздел с примерами.');
  }

  const examples = [];
  const samplePattern = /<div\b[^>]*class="[^"]*\bio-sample\b[^"]*"[^>]*>/gi;
  samplePattern.lastIndex = examplesHeading;
  let match;

  while ((match = samplePattern.exec(html))) {
    const sample = extractSection(html, 'div', match.index);
    if (!sample) {
      break;
    }

    const nameMatch = sample.html.match(/<h3\b[^>]*>([\s\S]*?)<\/h3\s*>/i);
    const name = nameMatch ? htmlToText(nameMatch[1]) : `Пример ${examples.length + 1}`;
    const codeBlocks = [];
    const codePattern = /<pre\b[^>]*>\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*<\/pre\s*>/gi;
    let codeMatch;

    while ((codeMatch = codePattern.exec(sample.html))) {
      codeBlocks.push(decodeHtmlEntities(codeMatch[1]).replace(/\r\n/g, '\n').trim());
    }

    if (codeBlocks.length >= 2) {
      examples.push({
        name,
        input: codeBlocks[0],
        expected: codeBlocks[1],
      });
    }
    samplePattern.lastIndex = sample.end;
  }

  if (examples.length === 0) {
    throw new Error('Не удалось извлечь примеры ввода и вывода со страницы.');
  }

  return examples;
}

function fetchPage(url, redirectsLeft) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'coderun-cli/1.0' } }, response => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        const location = response.headers.location;
        response.resume();

        if (!location || redirectsLeft === 0) {
          reject(new Error('Слишком много перенаправлений при загрузке страницы.'));
          return;
        }

        const redirectedUrl = new URL(location, url);
        if (redirectedUrl.protocol !== 'https:' || redirectedUrl.hostname !== 'coderun.yandex.ru') {
          reject(new Error('Перенаправление ведет за пределы coderun.yandex.ru.'));
          return;
        }

        resolve(fetchPage(redirectedUrl, redirectsLeft - 1));
        return;
      }

      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`CodeRun вернул HTTP ${response.statusCode}.`));
        return;
      }

      const chunks = [];
      let size = 0;

      response.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_RESPONSE_SIZE) {
          request.destroy(new Error('Размер страницы превышает допустимый предел.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      response.on('error', reject);
    });

    request.setTimeout(15000, () => request.destroy(new Error('Истекло время ожидания ответа CodeRun.')));
    request.on('error', reject);
  });
}

function getProblemSlug(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Укажите корректную ссылку, например https://coderun.yandex.ru/problem/median-union');
  }

  const match = url.pathname.match(/^\/problem\/([a-z0-9-]+)\/?$/i);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'coderun.yandex.ru' ||
    !match
  ) {
    throw new Error('Поддерживаются только ссылки вида https://coderun.yandex.ru/problem/<slug>.');
  }

  return { url, slug: match[1] };
}

function createSolutionFile(title, sections, url) {
  const description = [title, url, ...sections]
    .join('\n\n')
    .replace(/\*\//g, '* /')
    .split('\n')
    .map(line => ` * ${line}`)
    .join('\n');

  return `/*
${description}
 */

const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const lines = [];

rl.on('line', line => {
  lines.push(line);
});

rl.on('close', () => {
  const input = lines.join('\\n');

  // TODO: Реализуйте решение задачи.
});
`;
}

function createTestFile(slug, examples) {
  const tests = examples.map(test => `  {
    name: ${JSON.stringify(test.name)},
    input: ${JSON.stringify(test.input)},
    expected: ${JSON.stringify(test.expected)},
  }`).join(',\n');

  return `const { spawnSync } = require('child_process');
const path = require('path');

const solutionFile = path.join(__dirname, '${slug}.js');

const tests = [
${tests}
];

let passed = 0;
let failed = 0;

console.log(\`\\nЗапуск тестов: \${path.basename(solutionFile)}\\n\`);

for (const test of tests) {
  const result = spawnSync(process.execPath, [solutionFile], {
    input: test.input + '\\n',
    encoding: 'utf8',
    timeout: 5000,
  });

  if (result.error || result.status !== 0) {
    console.log(\`❌ \${test.name}\`);
    console.log(\`   Ошибка: \${result.error ? result.error.message : result.stderr}\\n\`);
    failed++;
    continue;
  }

  const actual = result.stdout.trim();
  const expected = test.expected.trim();

  if (actual === expected) {
    console.log(\`✅ \${test.name}\`);
    passed++;
  } else {
    console.log(\`❌ \${test.name}\`);
    console.log(\`   Ожидалось: "\${expected}"\`);
    console.log(\`   Получено:  "\${actual}"\`);
    failed++;
  }
}

console.log('\\n------------------------------');
console.log(\`Всего тестов: \${tests.length}\`);
console.log(\`Успешно:      \${passed}\`);
console.log(\`Провалено:    \${failed}\`);
console.log('------------------------------\\n');

if (failed > 0) {
  process.exitCode = 1;
}
`;
}

async function main() {
  if (process.argv.length !== 3) {
    throw new Error('Использование: coderun <ссылка-на-задачу>');
  }

  const { url, slug } = getProblemSlug(process.argv[2]);
  const solutionPath = path.join(process.cwd(), `${slug}.js`);
  const testPath = path.join(process.cwd(), `${slug}.test.js`);

  if (fs.existsSync(solutionPath) || fs.existsSync(testPath)) {
    throw new Error(`Файл ${slug}.js или ${slug}.test.js уже существует. Существующие файлы не перезаписываются.`);
  }

  const html = await fetchPage(url, MAX_REDIRECTS);
  const { title, sections } = extractDescription(html);
  const examples = extractExamples(html);

  fs.writeFileSync(solutionPath, createSolutionFile(title, sections, url.href), { flag: 'wx' });
  try {
    fs.writeFileSync(testPath, createTestFile(slug, examples), { flag: 'wx' });
  } catch (error) {
    fs.unlinkSync(solutionPath);
    throw error;
  }

  console.log(`Созданы файлы:\n- ${solutionPath}\n- ${testPath}`);
}

main().catch(error => {
  console.error(`Ошибка: ${error.message}`);
  process.exitCode = 1;
});
