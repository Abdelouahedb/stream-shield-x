// Runs in the page's own world, not beside shield.js. Signed-in X watches <title> and puts its
// "(3) " unread count back in front of any title it finds, so rewriting the title from shield.js
// can never hide the count: it only starts a rewrite war that freezes the tab. Instead, take the
// count out of X's own title writes while shield.js marks the root with data-xss-title-count.
(() => {
  const descriptor = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  if (!descriptor?.get || !descriptor.set || !descriptor.configurable) return;
  Object.defineProperty(Document.prototype, 'title', {
    ...descriptor,
    set(value) {
      if (!this.documentElement?.hasAttribute('data-xss-title-count')) {
        descriptor.set.call(this, value);
        return;
      }
      const title = String(value).replace(/^\(\d+\+?\)\s*/, '');
      // Writing an unchanged title still replaces its text, which X's title watcher would answer.
      if (descriptor.get.call(this) !== title) descriptor.set.call(this, title);
    },
  });
})();
