// Owner decision (24 Dec. 2026): a region of the sale list whose re-reads fell under the threshold cannot be bought for the
// moment. The visitor never reads an error: they read these two sentences, the second one leading to the watch request.
export const WATCH_PAUSED_CODE='WATCH_REGION_PAUSED';
export const WATCH_PAUSED_TEXT='Cette région est momentanément complétée.';
export const WATCH_PAUSED_ASK='Laissez-nous votre demande, on vous prévient.';
export const WATCH_REQUEST_HREF='/demande-veille';
