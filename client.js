const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

rl.question('Введите знаковое целое число (например, -1211): ', async (userInput) => {
  try {
    const response = await fetch('http://localhost:3000/api/v1/number-to-words', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: userInput })
    });

    const result = await response.json();

    if (response.ok) {
      console.log(`[Клиент] Ответ сервера: ${result.data.words}`);
    } else {
      console.error(`[Клиент] Ошибка (${response.status} ${result.error.code}): ${result.error.message}`);
    }
  } catch (err) {
    console.error('[Клиент] Не удалось подключиться к серверу:', err.message);
  } finally {
    rl.close();
  }
});
