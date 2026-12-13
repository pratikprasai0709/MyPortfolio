const readline = require("node:readline/promises");
const bcrypt = require("bcryptjs");

async function main() {
  if (!process.stdin.isTTY) {
    throw new Error("Run this command in an interactive terminal so the password is not saved in shell history.");
  }

  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  const password = await prompt.question("Admin password (minimum 12 characters): ");
  prompt.close();

  if (password.length < 12) throw new Error("Choose a password with at least 12 characters.");
  const hash = await bcrypt.hash(password, 12);
  console.log("\nSet this value as ADMIN_PASSWORD_HASH in your local .env and Vercel project settings:\n");
  console.log(hash);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
