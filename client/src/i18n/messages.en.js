// The English message table: the default language of the whole platform. Same keys as messages.ar.js. A plural message has
// the English forms (one, other); a key missing here shows the key (and warns in development). Add a message here first,
// then call t('area.thing'). Never join pieces of a sentence: put the variables inside one message.
import {marketingEn} from './areas/marketing.en.js';
import {accountEn} from './areas/account.en.js';
import {portalEn} from './areas/portal.en.js';
import {learnerEn} from './areas/learner.en.js';
import {adminEn} from './areas/admin.en.js';
import {offlineEn} from './areas/offline.en.js';
import {courseEn} from './areas/course.en.js';
import {tourEn} from './areas/tour.en.js';

const base = {
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.delete': 'Delete',
  'common.close': 'Close',
  'common.back': 'Back',
  'common.retry': 'Try again',
  'common.loading': 'Loading…',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.error': 'Something went wrong. Please try again.',
  'greeting.hello': 'Hello {name}',
  'lessons.count': {one: '1 lesson', other: '{count} lessons'},
  'streak.days': {one: '1 day in a row', other: '{count} days in a row'},
  'order.items': {one: '1 order', other: '{count} orders'},
};
export const en = {...base, ...marketingEn, ...accountEn, ...portalEn, ...learnerEn, ...adminEn, ...offlineEn, ...courseEn, ...tourEn};
