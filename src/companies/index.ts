import type { Company } from './company.ts';
import { orderCompany } from './order.ts';
import { supportCompany } from './support.ts';

/** A company the visitor can choose. */
export interface Choice {
  /** The end of its address: `#/run/support`. The first company has none. */
  path: string;
  name: string;
  /** What happens there, in one sentence. The mistake is not given away. */
  about: string;
  /** What stands below the map about the agents, if they do not follow fixed rules. */
  honest?: string;
  /** Pass `{ mistake: false }` for a company in which every agent does its job. */
  make(options: { mistake: boolean }): Company;
}

export const companies: readonly Choice[] = [
  { path: '', name: 'Orders', about: 'A customer orders brackets.', make: orderCompany },
  { path: '/support', name: 'Support', about: 'A customer returns a lamp.', make: supportCompany },
];
