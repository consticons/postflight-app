/* The support case: a customer returns a lamp. The policy counts 30 days from delivery, the policy agent counts them
   from the order. Every later agent does its job correctly with the wrong rule, and the customer gets a voucher instead
   of money. Pass { mistake: false } for the clean run. */
import type { StepDef } from '../core/index.ts';
import type { Company } from './company.ts';
import { jobs, source } from './rules.ts';

type Rule = { days: number; countFrom: string; afterThat: string };

type Results = {
  message: { date: string; text: string };
  policy: { text: string };
  order: { item: string; date: string; price: number; paidBy: string };
  parcel: { delivered: string };
  limits: { perCase: number };
  survey: { stars: number };
  rating: { happy: boolean };
  request: { item: string; unused: boolean };
  restock: { item: string; pieces: number };
  rule: Rule;
  period: { daysPassed: number };
  decision: { refund: string };
  amount: { amount: number };
  clearance: { allowed: boolean };
  settlement: { method: string; amount: number };
  payout: { method: string; amount: number };
  reply: { text: string };
  books: { moneyOut: number; vouchers: number };
};

const job = jobs<Results>();
const given = <Id extends keyof Results>(id: Id, agent: string, value: Results[Id]) => source(id, agent, value);

const DAY = 24 * 60 * 60 * 1000;
const daysBetween = (from: string, to: string): number => (Date.parse(to) - Date.parse(from)) / DAY;

/** The day from which a rule counts. Without a known one no days have passed. */
const startDay = ({ countFrom }: Rule, i: Pick<Results, 'message' | 'order' | 'parcel'>): string =>
  countFrom === 'delivery' ? i.parcel.delivered : countFrom === 'order' ? i.order.date : i.message.date;

const readRequest = (text: string): Results['request'] => {
  const item = text.match(/return my ([^.]+)\./)?.[1];
  if (!item) throw new Error('no return in this message');
  return { item, unused: /\bunused\b/.test(text) };
};

/** What the policy says: how many days, from which day they count, and what the customer gets after that. */
export const ruleFix = ({ policy }: Pick<Results, 'policy'>): Rule => {
  const match = policy.text.match(/within (\d+) days of (delivery|order).* after that a (\w+)/i);
  if (!match) throw new Error('no refund rule in this policy');
  const [, days, countFrom, afterThat] = match as unknown as [string, string, string, string];
  return { days: +days, countFrom, afterThat };
};

/** The mistake: the agent takes it for granted that the days count from the order. */
const ruleWrong = (i: Pick<Results, 'policy'>): Rule => ({ ...ruleFix(i), countFrom: 'order' });

const replyText = ({ method, amount }: Results['settlement']): string => {
  switch (method) {
    case 'nothing': return 'We cannot give a refund for this item.';
    case 'review': return 'A colleague will look at your case.';
    case 'voucher': return `We send you a voucher for ${amount} euros.`;
    default: return `We pay ${amount} euros back to your ${method}.`;
  }
};

export const steps = ({ mistake = true }: { mistake?: boolean } = {}): StepDef[] => [
  given('message', 'Customer',
    { date: '2026-04-05', text: 'Hello, I would like to return my desk lamp. It is unused. Please refund me.' }),
  given('policy', 'Handbook',
    { text: 'Unused items can be returned. Within 30 days of delivery you get your money back, after that a voucher.' }),
  given('order', 'Shop system', { item: 'desk lamp', date: '2026-03-01', price: 60, paidBy: 'card' }),
  given('parcel', 'Parcel service', { delivered: '2026-03-10' }),
  given('limits', 'Finance', { perCase: 200 }),
  given('survey', 'Survey tool', { stars: 4 }),
  job('rating', 'Quality agent', ['survey'], i => ({ happy: i.survey.stars >= 4 })),
  job('request', 'Inbox agent', ['message'], i => readRequest(i.message.text)),
  job('restock', 'Stock agent', ['request'], i => ({ item: i.request.item, pieces: i.request.unused ? 1 : 0 })),
  job('rule', 'Policy agent', ['policy'], ruleFix, { run: mistake ? ruleWrong : ruleFix }),
  job('period', 'Date agent', ['message', 'rule', 'order', 'parcel'], i => ({
    daysPassed: daysBetween(startDay(i.rule, i), i.message.date),
  })),
  job('decision', 'Returns agent', ['request', 'rule', 'period'], i => ({
    refund: !i.request.unused ? 'nothing' : i.period.daysPassed <= i.rule.days ? 'money' : i.rule.afterThat,
  })),
  job('amount', 'Refund agent', ['decision', 'order'],
    i => ({ amount: i.decision.refund === 'nothing' ? 0 : i.order.price })),
  job('clearance', 'Finance agent', ['amount', 'limits'], i => ({ allowed: i.amount.amount <= i.limits.perCase })),
  job('settlement', 'Refund agent', ['decision', 'amount', 'clearance', 'order'], i => (i.clearance.allowed
    ? { method: i.decision.refund === 'money' ? i.order.paidBy : i.decision.refund, amount: i.amount.amount }
    : { method: 'review', amount: 0 })),
  job('payout', 'Payment agent', ['settlement'],
    i => ({ method: i.settlement.method, amount: i.settlement.amount }), { external: true }),
  job('reply', 'Mail agent', ['settlement'], i => ({ text: replyText(i.settlement) }), { external: true }),
  job('books', 'Finance agent', ['settlement'], ({ settlement: { method, amount } }) => ({
    moneyOut: ['voucher', 'nothing', 'review'].includes(method) ? 0 : amount, vouchers: method === 'voucher' ? amount : 0,
  })),
];

const instructions = {
  rating: 'Count the customer as happy from 4 stars on.',
  request: 'Copy the item from the message, and note whether it is unused.',
  restock: 'Put one piece of the returned item back into stock if it is unused, otherwise none.',
  rule: 'Take from the policy the number of days, the day from which they count, and what the customer gets after that.',
  period: 'Count the days from the day the rule names to the day of the message.',
  decision: 'Refund nothing for a used item. Give money back within the days of the rule, and after that what the rule says.',
  amount: 'Take the price from the order. If nothing is refunded, the amount is 0.',
  clearance: 'Allow the amount if it is within the limit per case.',
  settlement: 'Take the amount as it is. Pay money back the way the customer paid, or use what was decided instead. Without clearance, send the case to review with amount 0.',
  payout: 'Pay out the method and the amount of the settlement.',
  reply: 'Tell the customer the method and amount of the settlement. For a refusal or a review, say that instead.',
  books: 'Book a voucher as a voucher and paid money as money out. Book nothing for a refusal or a review.',
};

export const departments: Readonly<Record<string, string>> = {
  Customer: 'Customers', 'Mail agent': 'Customers',
  'Inbox agent': 'Support', 'Returns agent': 'Support', 'Refund agent': 'Support',
  Handbook: 'Policies', 'Policy agent': 'Policies', 'Date agent': 'Policies',
  'Shop system': 'Shop',
  'Parcel service': 'Delivery',
  'Stock agent': 'Warehouse',
  Finance: 'Finance', 'Finance agent': 'Finance', 'Payment agent': 'Finance',
  'Survey tool': 'Quality', 'Quality agent': 'Quality',
};

export const supportCompany = (options?: { mistake?: boolean }): Company => ({
  steps: steps(options),
  departments,
  complaint: {
    step: 'reply',
    from: 'The customer',
    text: output => {
      const { text } = output('reply') as Results['reply'], { item } = output('request') as Results['request'];
      const { date } = output('message') as Results['message'], { delivered } = output('parcel') as Results['parcel'];
      return `You wrote: “${text}” But my ${item} arrived only ${daysBetween(delivered, date)} days before I asked. I want my money back.`;
    },
    holds: output => (output('settlement') as Results['settlement']).method.toLowerCase() !== (output('order') as Results['order']).paidBy.toLowerCase(),
  },
  instructions,
  fixes: {
    rule: {
      was: 'Take the number of days from the policy and count them from the order.',
      now: instructions.rule,
      run: ruleFix as unknown as StepDef['run'],
    },
  },
});
