// A criterion label asking for an identifiable decision-maker, on normalized text. Alone in its file on purpose: the browser
// needs this one expression (contact-channel.ts, read by the evidence review) and nothing else of icp-intents.ts, whose
// `node:crypto` import made every page load a 136 kB crypto polyfill (measured on 21 Dec. 2026, tests/browser-weight.test.ts).
export const DECISION_MAKER_LABEL=/(decisionnaire|decideur|decision[- ]?maker|dirigeant|interlocuteur|nominati)/;
