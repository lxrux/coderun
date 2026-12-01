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
  const nums = lines[1].split(' ').map(Number);
  let left = 0;
  let sum = 0;
  let count = 0;

  for (let right = 0; right < n; right++) {
    sum += nums[right];
    while (sum > k) {
      sum -= nums[left];
      left++;
    }

    if (sum === k) {
      count++;
    }
  }
  
  console.log(count);
});
