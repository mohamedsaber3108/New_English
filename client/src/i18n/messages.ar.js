// SHC-3: the Arabic message table. Keys are flat, dotted names (`area.thing`). A value is a string, or a plural object with all
// six Arabic categories (zero, one, two, few, many, other); `{count}` and any other `{name}` is filled from the variables.
// Numbers put into a message are written with Latin digits (see docs/I18N.md). Add a message here, then call t('area.thing').
import {marketingAr} from './areas/marketing.ar.js';
import {accountAr} from './areas/account.ar.js';
import {portalAr} from './areas/portal.ar.js';

const base = {
  'common.save': 'حفظ',
  'common.cancel': 'إلغاء',
  'common.delete': 'حذف',
  'common.close': 'إغلاق',
  'common.back': 'رجوع',
  'common.retry': 'حاول مرة أخرى',
  'common.loading': 'جارٍ التحميل…',
  'common.yes': 'نعم',
  'common.no': 'لا',
  'common.error': 'حدث خطأ. حاول مرة أخرى.',
  'greeting.hello': 'أهلًا {name}',
  'lessons.count': {zero: 'لا توجد دروس', one: 'درس واحد', two: 'درسان', few: '{count} دروس', many: '{count} درسًا', other: '{count} درس'},
  'streak.days': {zero: 'لا أيام متتالية', one: 'يوم واحد متتالٍ', two: 'يومان متتاليان', few: '{count} أيام متتالية', many: '{count} يومًا متتاليًا', other: '{count} يوم متتالٍ'},
  'order.items': {zero: 'لا طلبات', one: 'طلب واحد', two: 'طلبان', few: '{count} طلبات', many: '{count} طلبًا', other: '{count} طلب'},
};
export const ar = {...base, ...marketingAr, ...accountAr, ...portalAr};
