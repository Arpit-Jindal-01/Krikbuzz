import * as ns from 'web-push';

/** web-push is CommonJS (`module.exports = instance`): depending on the loader the instance is the namespace or its `default`. */
export const webpush: typeof ns = (ns as unknown as { default?: typeof ns }).default ?? ns;
