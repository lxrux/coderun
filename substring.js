const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const lines = [];

rl.on('line', input => {
  lines.push(input);
});

rl.on('close', () => {
  const [n, k] = lines[0].split(' ').map(Number);
  const str = lines[1];

  const chars = new Array(26).fill(0);

  let left = 0;

  let maxLength = 0;
  let maxStart = 0;

  for (let right = 0; right < n; right++) {
    const charIndex = str.charCodeAt(right) - 97;
    chars[charIndex]++;
    while (chars[charIndex] > k) {
      const leftCharIndex = str.charCodeAt(left) - 97;

      chars[leftCharIndex]--;
      left++;
    }

    const currentLength = right - left + 1;

    if (currentLength > maxLength) {
      maxLength = currentLength;
      maxStart = left;
    }
  }

  console.log(maxLength, maxStart + 1);
});
