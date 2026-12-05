// SHC-3: <Ltr> wraps English text (an email, an order reference like USL-AB12, a word, a URL, a phone number) inside an Arabic
// sentence so it keeps its own left-to-right order and does not reorder the Arabic around it. It renders <bdi dir="ltr" lang="en">:
// `bdi` isolates the text from its neighbours (so a trailing "." or ")" is not pulled to the wrong side), `dir="ltr"` sets the
// order, and `lang="en"` lets screen readers and fonts treat it as English. `lang` can be changed ('de', 'fr'); `as` can be
// 'span' or 'code' when you need that element.
import React from 'react';

const TAGS = ['bdi', 'span', 'code', 'b', 'strong', 'em', 'kbd'];

export function Ltr({children, lang = 'en', as = 'bdi', className, ...rest}) {
  const Tag = TAGS.includes(as) ? as : 'bdi';
  return <Tag {...rest} dir="ltr" lang={lang} className={className}>{children}</Tag>; // rest first: a caller cannot turn dir="ltr" off
}
