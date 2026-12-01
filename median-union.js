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
  const [N, L] = lines[0].split(' ').map(Number);

  for (let index = 1; index < N; index++) {
    let left = lines[index].trim().split(' ').map(Number);
    for (let i = index + 1; i < N + 1; i++) {
      let right = lines[i].trim().split(' ').map(Number);
      
      let currentIndex = 0;
      let current = 0;
      let leftIndex = 0;
      let rightIndex = 0;
      while (currentIndex < L) {
        if (leftIndex < L && (rightIndex >= L || left[leftIndex] <= right[rightIndex])) {
          current = left[leftIndex];
          leftIndex++;
        }
        else {
          current = right[rightIndex];
          rightIndex++;
        }
        currentIndex++;
      }

      console.log(current);
    }
  }
});
