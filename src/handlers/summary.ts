import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard, registerMainMenuItem } from "../toolkit/index.js";
import { formatMoney, getFinanceData, now } from "../finance.js";

registerMainMenuItem({ label: "📊 Last 7 days", data: "finance:summary", order: 20 });
const composer = new Composer<Ctx>();
async function render(ctx: Ctx, edit = false) {
  const data = await getFinanceData(ctx); const cutoff = now() - 7 * 24 * 60 * 60 * 1000;
  const entries = data.entries.filter((entry) => Date.parse(entry.date) >= cutoff);
  const keyboard = inlineKeyboard([[inlineButton("Back to menu", "menu:main")]]);
  const text = entries.length === 0 ? "No entries in the last 7 days — tap Add entry to record one." : (() => {
    const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
    const byCategory = new Map<string, number>(); for (const entry of entries) byCategory.set(entry.category, (byCategory.get(entry.category) ?? 0) + entry.amount);
    const lines = [...byCategory.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([category, amount]) => `${category}: ${formatMoney(amount, data.profile.currency)}`);
    return `Last 7 days: ${formatMoney(total, data.profile.currency)}\n${lines.join("\n")}`;
  })();
  if (edit) await ctx.editMessageText(text, { reply_markup: keyboard }); else await ctx.reply(text, { reply_markup: keyboard });
}
composer.command("summary", async (ctx) => render(ctx));
composer.callbackQuery("finance:summary", async (ctx) => { await ctx.answerCallbackQuery(); await render(ctx, true); });

export default composer;
