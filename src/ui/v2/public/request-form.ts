// The two public forms (a demo of the watch, three prospects of a zone) share these styles: fields on paper, one ink button.
export const REQUEST_FORM_CSS=String.raw`
/* ── Forms (a request for a demo, three prospects): fields on paper, one button ─────────────────────── */
.pos-ui.pos-public .pos-request{display:grid;gap:var(--pos-space-4);max-width:var(--pos-public-reading)}
.pos-ui.pos-public .pos-request label{display:grid;gap:6px;margin:0;font-size:var(--pos-text-base);font-weight:600;color:var(--pos-text-1)}
.pos-ui.pos-public .pos-request label small{font-weight:var(--pos-weight-regular);color:var(--pos-text-2)}
.pos-ui.pos-public .pos-request :is(input,select,textarea){width:100%;min-height:50px;margin:0;padding:10px 12px;border:1px solid var(--pos-border-strong);border-radius:var(--pos-radius-md);background:var(--pos-surface-card);
 color:var(--pos-text-1);font:inherit;font-size:16px;font-weight:var(--pos-weight-regular)}
.pos-ui.pos-public .pos-request textarea{min-height:104px;resize:vertical}
.pos-ui.pos-public .pos-request__row{display:grid;gap:var(--pos-space-4);grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))}
.pos-ui.pos-public .pos-request .pos-request__consent{display:flex;align-items:flex-start;gap:12px;font-weight:var(--pos-weight-regular);font-size:var(--pos-text-sm);color:var(--pos-text-2)}
.pos-ui.pos-public .pos-request .pos-request__consent input{flex-shrink:0;width:22px;min-height:0;height:22px;margin:0;padding:0;accent-color:var(--pos-accent)}
/* Hidden wherever the form is drawn: a person who saw it and filled it would be taken for a robot. */
.pos-request__trap{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
.pos-ui.pos-public .pos-request__status{margin:0;padding:var(--pos-space-3) 0;border:solid var(--pos-border-strong);border-width:1px 0;color:var(--pos-text-1);font-size:var(--pos-text-base)}
.pos-ui.pos-public .pos-request__status--error{font-weight:600}
.pos-ui.pos-public .pos-request button{justify-self:start;min-height:58px}
`;
