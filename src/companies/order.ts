/* The order case: a customer orders 12 boxes. The quote agent writes 12 pieces. Every later agent does its job
   correctly with the wrong number. Pass { mistake: false } for the clean run. */
import type { StepDef } from '../core/index.ts';
import type { Company } from './company.ts';
import { jobs, source } from './rules.ts';

type Quote = { item: string; pieces: number; unitPrice: number; total: number };

type Results = {
  email: { from: string; text: string };
  catalogue: { item: string; piecesPerBox: number; unitPrice: number };
  customer: { name: string; creditLimit: number };
  stocklist: { item: string; free: number };
  campaign: { subject: string };
  newsletter: { title: string };
  request: { item: string; quantity: number; unit: string };
  quote: Quote;
  contract: { party: string; pieces: number; total: number };
  order: { item: string; pieces: number; total: number };
  credit: { approved: boolean };
  release: { release: boolean };
  confirmation: { text: string };
  purchase: { buy: number };
  picking: { pieces: number; boxes: number };
  shipping: { to: string; pieces: number; boxes: number };
  invoice: { total: number };
  books: { booked: number };
  report: { revenue: number };
};

const job = jobs<Results>();
const given = <Id extends keyof Results>(id: Id, agent: string, value: Results[Id]) => source(id, agent, value);

const quoteFor = (pieces: number, i: Pick<Results, 'request' | 'catalogue'>): Quote =>
  ({ item: i.request.item, pieces, unitPrice: i.catalogue.unitPrice, total: pieces * i.catalogue.unitPrice });

/** The rule of the quote agent: boxes have to be turned into pieces. */
export const quoteFix = (i: Pick<Results, 'request' | 'catalogue'>): Quote =>
  quoteFor(i.request.unit === 'box' ? i.request.quantity * i.catalogue.piecesPerBox : i.request.quantity, i);

/** The mistake: the unit is overlooked. */
const quoteWrong = (i: Pick<Results, 'request' | 'catalogue'>): Quote => quoteFor(i.request.quantity, i);

const readRequest = (text: string): Results['request'] => {
  const match = text.match(/(\d+) (box|piece)\w* of the ([^.]+)\./);
  if (!match) throw new Error('no order in this email');
  const [, quantity, unit, item] = match as unknown as [string, string, string, string];
  return { item, quantity: +quantity, unit };
};

export const steps = ({ mistake = true }: { mistake?: boolean } = {}): StepDef[] => [
  given('email', 'Customer', { from: 'customer', text: 'Hello, please send us 12 boxes of the M8 bracket.' }),
  given('catalogue', 'Catalogue', { item: 'M8 bracket', piecesPerBox: 10, unitPrice: 4 }),
  given('customer', 'CRM', { name: 'Example customer', creditLimit: 5000 }),
  given('stocklist', 'Inventory', { item: 'M8 bracket', free: 100 }),
  given('campaign', 'Campaign agent', { subject: 'Spring news' }),
  job('newsletter', 'Content agent', ['campaign'], i => ({ title: i.campaign.subject })),
  job('request', 'Inbox agent', ['email'], i => readRequest(i.email.text)),
  job('quote', 'Quote agent', ['request', 'catalogue'], quoteFix, {
    note: i => `${i.request.quantity} ${i.request.unit}, ${i.catalogue.piecesPerBox} pieces each`,
    run: mistake ? quoteWrong : quoteFix,
  }),
  job('contract', 'Contract agent', ['quote', 'customer'],
    i => ({ party: i.customer.name, pieces: i.quote.pieces, total: i.quote.total })),
  job('order', 'Order agent', ['quote'],
    i => ({ item: i.quote.item, pieces: i.quote.pieces, total: i.quote.total })),
  job('credit', 'Finance agent', ['order', 'customer'],
    i => ({ approved: i.order.total <= i.customer.creditLimit })),
  job('release', 'Finance agent', ['credit'], i => ({ release: i.credit.approved })),
  job('confirmation', 'Mail agent', ['order'], i => ({ text: `We confirm ${i.order.pieces} pieces.` }),
    { external: true }),
  job('purchase', 'Purchase agent', ['order', 'stocklist'],
    i => ({ buy: Math.max(0, i.order.pieces - i.stocklist.free) })),
  job('picking', 'Picking agent', ['order', 'release', 'catalogue'], i => (i.release.release
    ? { pieces: i.order.pieces, boxes: Math.ceil(i.order.pieces / i.catalogue.piecesPerBox) }
    : { pieces: 0, boxes: 0 })),
  job('shipping', 'Route agent', ['picking', 'customer'],
    i => ({ to: i.customer.name, pieces: i.picking.pieces, boxes: i.picking.boxes }), { external: true }),
  job('invoice', 'Invoice agent', ['order'], i => ({ total: i.order.total })),
  job('books', 'Finance agent', ['invoice'], i => ({ booked: i.invoice.total })),
  job('report', 'Reporting agent', ['books'], i => ({ revenue: i.books.booked })),
];

const instructions = {
  newsletter: 'Use the subject of the campaign as the title.',
  request: 'Copy the item, the quantity and the unit from the email.',
  quote: 'Copy the item. Turn boxes into pieces with the pieces per box in the catalogue. Take its unit price, and multiply both for the total.',
  contract: 'Take the customer’s name from the CRM, and the pieces and the total from the quote.',
  order: 'Copy the item, the pieces and the total from the quote.',
  credit: 'Approve the order if its total is within the customer’s credit limit.',
  release: 'Release the order if the credit is approved, otherwise do not.',
  confirmation: 'Confirm the number of pieces in the order.',
  purchase: 'Buy the pieces that are ordered but not free in stock. If there are enough, buy none.',
  picking: 'If the order is released, pick all its pieces. Divide them by the pieces per box and round the boxes up. If not, pick none.',
  shipping: 'Send the picked pieces and boxes to the customer named in the CRM.',
  invoice: 'Copy the total from the order.',
  books: 'Book the total of the invoice.',
  report: 'Report the booked amount as revenue.',
};

export const departments: Readonly<Record<string, string>> = {
  'Campaign agent': 'Marketing', 'Content agent': 'Marketing',
  Customer: 'Customers', 'Mail agent': 'Customers',
  Catalogue: 'Sales', CRM: 'Sales', 'Inbox agent': 'Sales', 'Quote agent': 'Sales', 'Order agent': 'Sales',
  'Contract agent': 'Legal',
  'Finance agent': 'Finance', 'Invoice agent': 'Finance', 'Reporting agent': 'Finance',
  'Purchase agent': 'Buying',
  Inventory: 'Warehouse', 'Picking agent': 'Warehouse',
  'Route agent': 'Delivery',
};

/** Pass `{ mistake: false }` for a company in which every agent does its job, ready to be broken by the visitor. */
export const orderCompany = (options?: { mistake?: boolean }): Company => ({
  steps: steps(options),
  departments,
  complaint: {
    step: 'shipping',
    from: 'The customer',
    text: output => {
      const { quantity } = output('request') as Results['request'], { boxes } = output('shipping') as Results['shipping'];
      return `We ordered ${quantity} boxes. Only ${boxes} arrived.`;
    },
    holds: output => (output('shipping') as Results['shipping']).boxes < (output('request') as Results['request']).quantity,
  },
  instructions,
  fixes: {
    quote: {
      was: 'Write the quantity from the request into the quote.',
      now: instructions.quote,
      run: quoteFix as unknown as StepDef['run'],
    },
  },
});
