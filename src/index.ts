import { buildBot } from "./bot.js";
import { setDefaultCommands } from "./toolkit/index.js";

async function main() {
  const token = process.env.BOT_TOKEN;
  if (!token) {
    console.error("BOT_TOKEN is required");
    process.exit(1);
  }
  const bot = await buildBot(token);
  // The button menu is primary. These two commands remain useful shortcuts for
  // users who are already typing an amount or want a compact summary.
  await setDefaultCommands(bot, [
    { command: "add", description: "Create a guided entry" },
    { command: "summary", description: "Last 7 days" },
  ]);
  bot.start();
}

main().catch((err) => {
  console.error("fatal:", err);
  process.exit(1);
});
