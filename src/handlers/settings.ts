import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard, registerMainMenuItem } from "../toolkit/index.js";
import { getFinanceData, saveFinanceData, syncPending } from "../finance.js";

registerMainMenuItem({ label: "⚙️ Settings", data: "finance:settings", order: 30 });

const composer = new Composer<Ctx>();
const currencies = ["RUB", "USD", "EUR"];
async function screen(ctx: Ctx, edit: boolean) {
  const data = await getFinanceData(ctx);
  const text = `Currency: ${data.profile.currency}.\nSheet exports use the destination configured by the owner.`;
  const keyboard = inlineKeyboard([
    currencies.map((currency) => inlineButton(currency, `finance:currency:${currency}`)),
    [inlineButton("Sync saved entries", "finance:sync")],
    [inlineButton("Back to menu", "menu:main")],
  ]);
  if (edit) await ctx.editMessageText(text, { reply_markup: keyboard }); else await ctx.reply(text, { reply_markup: keyboard });
}
composer.callbackQuery("finance:settings", async (ctx) => { await ctx.answerCallbackQuery(); await screen(ctx, true); });
composer.callbackQuery(/^finance:currency:(RUB|USD|EUR)$/, async (ctx) => {
  await ctx.answerCallbackQuery(); const data = await getFinanceData(ctx); data.profile.currency = ctx.match[1]; await saveFinanceData(ctx, data);
  await ctx.editMessageText(`Currency set to ${ctx.match[1]}.`, { reply_markup: inlineKeyboard([[inlineButton("Back to settings", "finance:settings")]]) });
});
composer.callbackQuery("finance:sync", async (ctx) => {
  await ctx.answerCallbackQuery(); const data = await getFinanceData(ctx); const result = await syncPending(ctx, data);
  const text = result === "synced" ? "Saved entries are synced to your sheet." : result === "not-configured" ? "Sheet sync isn't set up yet. Your entries stay saved here." : "Couldn't reach Google Sheets. Your entries are safe and will retry later.";
  await ctx.editMessageText(text, { reply_markup: inlineKeyboard([[inlineButton("Back to settings", "finance:settings")]]) });
});
export default composer;
