/* The demo case: a customer orders 12 boxes. The quote agent writes 12 pieces. Every later agent does its job
   correctly with the wrong number. Pass {mistake:false} to get the clean run.
   A rule says what must follow from the inputs. The check compares every field with it. */
const src = (id, agent, value) => ({ id, agent, reads: [], run: () => value, check: () => ({ ok: true, why: 'original source' }) });
const follows = (rule, note) => (inputs, out) => {
  const want = rule(inputs), keys = [...new Set([...Object.keys(want), ...Object.keys(out ?? {})])], bad = keys.find(k => want[k] !== out?.[k]);
  return bad === undefined ? { ok: true, why: 'follows from its inputs' } : { ok: false, field: bad, why: `${note ? note(inputs) + ': ' : ''}${bad}: expected ${want[bad]}, found ${out?.[bad]}` };
};
const job = (id, agent, reads, rule, more = {}) => ({ id, agent, reads, run: rule, check: follows(rule, more.note), ...more });

export const quoteFix = i => { const q = i.request.unit === 'box' ? i.request.quantity * i.catalogue.piecesPerBox : i.request.quantity; return { item: i.request.item, pieces: q, unitPrice: i.catalogue.unitPrice, total: q * i.catalogue.unitPrice }; };
const quoteWrong = i => ({ item: i.request.item, pieces: i.request.quantity, unitPrice: i.catalogue.unitPrice, total: i.request.quantity * i.catalogue.unitPrice });

export const steps = ({ mistake = true } = {}) => [
  src('email', 'Customer', { from: 'customer', text: 'Hello, please send us 12 boxes of the M8 bracket.' }),
  src('catalogue', 'Catalogue', { item: 'M8 bracket', piecesPerBox: 10, unitPrice: 4 }),
  src('customer', 'CRM', { name: 'Example customer', creditLimit: 5000 }),
  src('stocklist', 'Inventory', { item: 'M8 bracket', free: 100 }),
  src('campaign', 'Campaign agent', { subject: 'Spring news' }),
  job('newsletter', 'Content agent', ['campaign'], i => ({ title: i.campaign.subject })),
  job('request', 'Inbox agent', ['email'], i => { const [, n, u, item] = i.email.text.match(/(\d+) (box|piece)\w* of the ([^.]+)\./); return { item, quantity: +n, unit: u }; }),
  { ...job('quote', 'Quote agent', ['request', 'catalogue'], quoteFix, { note: i => `${i.request.quantity} ${i.request.unit}, ${i.catalogue.piecesPerBox} pieces each` }), run: mistake ? quoteWrong : quoteFix },
  job('contract', 'Contract agent', ['quote', 'customer'], i => ({ party: i.customer.name, pieces: i.quote.pieces, total: i.quote.total })),
  job('order', 'Order agent', ['quote'], i => ({ item: i.quote.item, pieces: i.quote.pieces, total: i.quote.total })),
  job('credit', 'Finance agent', ['order', 'customer'], i => ({ approved: i.order.total <= i.customer.creditLimit })),
  job('release', 'Finance agent', ['credit'], i => ({ release: i.credit.approved })),
  job('confirmation', 'Mail agent', ['order'], i => ({ text: `We confirm ${i.order.pieces} pieces.` }), { external: true }),
  job('purchase', 'Purchase agent', ['order', 'stocklist'], i => ({ buy: Math.max(0, i.order.pieces - i.stocklist.free) })),
  job('picking', 'Picking agent', ['order', 'release', 'catalogue'], i => ({ pieces: i.release.release ? i.order.pieces : 0, boxes: i.release.release ? Math.ceil(i.order.pieces / i.catalogue.piecesPerBox) : 0 })),
  job('shipping', 'Route agent', ['picking', 'customer'], i => ({ to: i.customer.name, pieces: i.picking.pieces, boxes: i.picking.boxes }), { external: true }),
  job('invoice', 'Invoice agent', ['order'], i => ({ total: i.order.total })),
  job('books', 'Finance agent', ['invoice'], i => ({ booked: i.invoice.total })),
  job('report', 'Reporting agent', ['books'], i => ({ revenue: i.books.booked }))
];
