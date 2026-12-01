
const { spawnSync } = require('child_process');
const path = require('path');

// Файл с решением задачи
const solutionFile = path.join(__dirname, 'sum-of-numbers.js');

// Тестовые данные
const tests = [
    {
        name: 'Пример 1',
        input: `5 17
17 7 10 7 10`,
        expected: '4'
    },
    {
        name: 'Пример 2',
        input: `5 10
1 2 3 4 1`,
        expected: '2'
    },
    {
        name: 'Один элемент',
        input: `1 5
5`,
        expected: '1'
    },
    {
        name: 'Нет подходящих отрезков',
        input: `3 100
1 2 3`,
        expected: '0'
    }
];

// Запуск тестов
let passed = 0;
let failed = 0;

console.log(`\nЗапуск тестов: ${path.basename(solutionFile)}\n`);

for (const test of tests) {
    const result = spawnSync(
        process.execPath,
        [solutionFile],
        {
            input: test.input + '\n',
            encoding: 'utf8',
            timeout: 5000
        }
    );

    if (result.error) {
        console.log(`❌ ${test.name}`);
        console.log(`   Ошибка: ${result.error.message}\n`);
        failed++;
        continue;
    }

    if (result.status !== 0) {
        console.log(`❌ ${test.name}`);
        console.log(`   Код завершения: ${result.status}`);
        console.log(`   stderr: ${result.stderr}\n`);
        failed++;
        continue;
    }

    // Нормализуем пробелы и переносы строк
    const actual = result.stdout.trim();
    const expected = test.expected.trim();

    if (actual === expected) {
        console.log(`✅ ${test.name}`);
        passed++;
    } else {
        console.log(`❌ ${test.name}`);
        console.log(`   Ожидалось: "${expected}"`);
        console.log(`   Получено:  "${actual}"`);
        failed++;
    }
}

console.log('\n------------------------------');
console.log(`Всего тестов: ${tests.length}`);
console.log(`Успешно:      ${passed}`);
console.log(`Провалено:    ${failed}`);
console.log('------------------------------\n');

if (failed > 0) {
    process.exitCode = 1;
}
