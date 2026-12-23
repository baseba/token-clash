const versionedModule = document.createElement('link');
versionedModule.rel = 'modulepreload';
versionedModule.href = '/shared/creature.js?v=test';
document.head.append(versionedModule);

HTMLImageElement.prototype.decode = async () => {};
