const legacyEntry = document.createElement('link');
legacyEntry.rel = 'modulepreload';
legacyEntry.href = '/app.js?v=test';
document.head.append(legacyEntry);
