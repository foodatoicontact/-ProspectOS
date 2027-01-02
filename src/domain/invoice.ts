// What ProspectOS writes on every invoice (owner request, 2 Jan. 2027). One place only: the seller and the VAT sentence are those
// of the legal pages (src/domain/legal.ts, EDITOR). Changing EDITOR.vatStatus changes the pages and the invoices together.
// Stripe copies the footer of the customer on each of their new invoices; an invoice already issued never changes. It is written when
// the customer is created, before each payment page and before the move to annual billing. The day the sentence changes, the
// customers of before keep the former one until they are updated once (docs/WATCH_SELF_SERVICE.md, « Facture »).
import {EDITOR} from './legal.ts';
export const INVOICE_FOOTER=[EDITOR.name,EDITOR.address,`SIREN ${EDITOR.siren}`,EDITOR.vatStatus].join('\n');
// The buyer's number, under its own name: « SIREN » alone was read as the seller's.
export const CUSTOMER_SIREN_FIELD='SIREN du client';
