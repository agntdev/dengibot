import { Composer } from "grammy";
import type { Ctx } from "../bot.js";
import { inlineButton, inlineKeyboard, registerMainMenuItem } from "../toolkit/index.js";
import { appendEntry, categoryFor, getFinanceData, makeEntry, parseQuickAdd, saveFinanceData, syncPending, tagsFrom } from "../finance.js";

registerMainMenuItem({ label: "➕ Add entry", data: "finance:add", order: 10 });

const composer = new Composer<Ctx>();
const cancelKeyboard = inlineKeyboard([[inlineButton("Cancel", "finance:cancel")]]);
const typeKeyboard = inlineKeyboard([[inlineButton("Expense", "finance:type:expense"), inlineButton("Income", "finance:type:income")], [inlineButton("Cancel", "finance:cancel")]]);
function categoryKeyboard(categories: string[], suggested: string) {
  const ordered = [suggested, ...categories.filter((category) => category !== suggested)];
  const rows = [] as ReturnType<typeof inlineButton>[][];
  for (let index = 0; index < ordered.length; index += 2) rows.push(ordered.slice(index, index + 2).map((category) => inlineButton(category, `finance:category:${category}`)));
  rows.push([inlineButton("Cancel", "finance:cancel")]);
  return inlineKeyboard(rows);
}

async function promptAmount(ctx: Ctx, edit = false) {
  ctx.session.step = "amount"; ctx.session.draft = undefined;
  const text = "Choose the type, then send the amount.";
  if (edit) await ctx.editMessageText(text, { reply_markup: typeKeyboard });
  else await ctx.reply(text, { reply_markup: typeKeyboard });
}
async function store(ctx: Ctx, amount: number, note: string, category: string): Promise<void> {
  const data = await getFinanceData(ctx);
  const entry = makeEntry(data, amount, note, category);
  appendEntry(data, entry); await saveFinanceData(ctx, data);
  const sync = await syncPending(ctx, data);
  const suffix = sync === "not-configured" ? "\n\nSheet sync isn't set up yet. Your entry is saved here." : sync === "retry" ? "\n\nYour entry is saved. Sheet sync will retry with the next entry." : "";
  await ctx.reply(`${amount < 0 ? "Expense" : "Income"} saved in ${category}.${suffix}`, { reply_markup: inlineKeyboard([[inlineButton("Edit category", "entry:edit_category")], [inlineButton("Back to menu", "menu:main")]]) });
}

composer.command("add", async (ctx) => promptAmount(ctx));
composer.callbackQuery("finance:add", async (ctx) => { await ctx.answerCallbackQuery(); await promptAmount(ctx, true); });
composer.callbackQuery("finance:cancel", async (ctx) => { await ctx.answerCallbackQuery(); ctx.session.step = undefined; ctx.session.draft = undefined; await ctx.editMessageText("Entry cancelled.", { reply_markup: inlineKeyboard([[inlineButton("Back to menu", "menu:main")]]) }); });
composer.callbackQuery(/^finance:type:(expense|income)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  ctx.session.step = "amount"; ctx.session.draft = { amount: ctx.match[1] === "income" ? 1 : -1 };
  await ctx.editMessageText("Send the amount, for example 250.", { reply_markup: cancelKeyboard });
});
composer.on("message:text", async (ctx, next) => {
  const text = ctx.message.text.trim();
  if (ctx.session.step === "amount") {
    const amount = Number(text.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) { await ctx.reply("Send a positive amount, for example 250.", { reply_markup: cancelKeyboard }); return; }
    const sign = ctx.session.draft?.amount === 1 ? 1 : -1;
    ctx.session.draft = { amount: sign * amount }; ctx.session.step = "note";
    await ctx.reply("Add a note or tag, for example coffee #work.", { reply_markup: cancelKeyboard }); return;
  }
  if (ctx.session.step === "note") {
    if (!text || text.length > 300) { await ctx.reply("Add a short note of up to 300 characters.", { reply_markup: cancelKeyboard }); return; }
    ctx.session.draft = { ...(ctx.session.draft ?? { amount: -1 }), note: text, tags: tagsFrom(text) }; ctx.session.step = "category";
    const category = categoryFor(text, ctx.session.draft.amount); const data = await getFinanceData(ctx);
    await ctx.reply(`Choose a category. Suggested: ${category}.`, { reply_markup: categoryKeyboard(data.categories, category) }); return;
  }
  const parsed = parseQuickAdd(text);
  if (parsed.ambiguous) { await ctx.reply("I found more than one amount. Send one amount and a note, for example -250 coffee."); return; }
  if (parsed.amount === undefined || !parsed.note) return next();
  await store(ctx, parsed.amount, parsed.note, categoryFor(parsed.note, parsed.amount));
});
composer.callbackQuery(/^finance:category:([A-Za-z]+)$/, async (ctx) => {
  await ctx.answerCallbackQuery(); const category = ctx.match[1]; const draft = ctx.session.draft;
  if (!draft?.note || !draft.amount) { await ctx.reply("That entry is no longer open. Tap Add to start again."); return; }
  const data = await getFinanceData(ctx);
  if (!data.categories.includes(category)) { await ctx.reply("That category isn't available. Choose one from the list."); return; }
  ctx.session.step = undefined; ctx.session.draft = undefined;
  await store(ctx, draft.amount, draft.note, category);
});

export default composer;
