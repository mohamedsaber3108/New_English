// The text of an API answer in the language of the page on screen. The server sends the Arabic text as `error` / `message`
// and, for the texts it knows, an English twin as `errorEn` / `messageEn` (server/messagesEn.js). On an English page the
// twin is used when there is one; otherwise (or on an Arabic page) the original text is shown, never nothing.
export const apiText = (data, field = 'error', lang = 'en') => {
  const own = data && typeof data[field] === 'string' ? data[field] : '';
  const en = data && typeof data[field + 'En'] === 'string' ? data[field + 'En'] : '';
  return lang === 'en' && en ? en : own;
};
