// Chrome supplies the sender. Never take the tab, document or network address from a page message.
function readingDocument(sender) {
  return sender?.id === chrome.runtime.id && Number.isInteger(sender.tab?.id) &&
    sender.frameId === 0 && !!sender.documentId && /^(https?:\/\/|file:\/\/)/.test(sender.url || '');
}
function translationInput(message) {
  if (typeof message?.image !== 'string' || message.image.length > 24 * 1024 * 1024 ||
      !/^data:image\/(?:png|jpeg|webp);base64,/.test(message.image))
    throw Error('Captura inválida.');
  const context = Array.isArray(message.context) ? message.context.slice(-8)
    .filter(b => typeof b?.original === 'string' && typeof b.text === 'string')
    .map(b => ({original:b.original.slice(0,350), text:b.text.slice(0,350)})) : [];
  return {image:message.image, context};
}
