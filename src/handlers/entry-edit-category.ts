import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard } from "../toolkit/index.js";
import { getFinanceData, saveFinanceData, syncPending } from "../finance.js";

const composer = new Composer<Ctx>();

composer.callbackQuery("entry:edit_category", async (ctx) => {
  await ctx.answerCallbackQuery();
  const data = await getFinanceData(ctx); const entry = data.entries.at(-1);
  if (!entry) { await ctx.reply("No entries yet — tap Add entry to create one."); return; }
  const rows = [] as ReturnType<typeof inlineButton>[][];
  for (let index = 0; index < data.categories.length; index += 2) rows.push(data.categories.slice(index, index + 2).map((name) => inlineButton(name, `entry:set_category:${name}`)));
  rows.push([inlineButton("Back to menu", "menu:main")]);
  await ctx.reply("Choose the correct category.", { reply_markup: inlineKeyboard(rows) });
});
composer.callbackQuery(/^entry:set_category:([A-Za-z]+)$/, async (ctx) => {
  await ctx.answerCallbackQuery(); const category = ctx.match[1]; const data = await getFinanceData(ctx); const entry = data.entries.at(-1);
  if (!entry || !data.categories.includes(category)) { await ctx.reply("That category isn't available. Try again from your last entry."); return; }
  entry.category = category; data.pending.push(entry); await saveFinanceData(ctx, data); await syncPending(ctx, data);
  await ctx.editMessageText(`Category updated to ${category}.`, { reply_markup: inlineKeyboard([[inlineButton("Back to menu", "menu:main")]]) });
});

export default composer;
