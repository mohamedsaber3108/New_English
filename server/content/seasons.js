// Step 2.3: the seasons that ship with the app. The Ramadan tasks come from content/ramadan-30.md; the listening lines and
// Arabic titles are ours. A season is off until the team shows it in Control Center, Practice content, Seasons.
const scene = (ref, title, titleAr) => ({kind: 'scene', ref, title, titleAr});
const speak = (title, titleAr, minWords) => ({kind: 'speak', title, titleAr, minWords});
const write = (title, titleAr, minWords) => ({kind: 'write', title, titleAr, minWords});
const words = (title, titleAr) => ({kind: 'words', title, titleAr, count: 8});
const listen = (title, titleAr, text) => ({kind: 'listen', title, titleAr, text, minScore: 80});

export const SEASONS = [
  {id: 'ramadan-2027', title: 'Ramadan season', titleAr: 'موسم رمضان', about: 'Thirty short tasks, about five minutes each. Any hour of the day. Finish 25 for the season certificate.', aboutAr: '30 مهمة قصيرة، حوالي 5 دقايق للواحدة، في أي وقت من اليوم. خلّص 25 وتاخد شهادة الموسم.',
    start: '2027-02-08', finish: 25, audience: 'all', live: false, freeWeek: false, days: [
      speak('Say what you hope to learn this month, in 3 sentences', 'قول نفسك تتعلم إيه الشهر ده في 3 جمل', 15),
      scene('cafe-order', 'Order at the café', 'اطلب في الكافيه'),
      words('8 words for food and drinks', '8 كلمات عن الأكل والشرب'),
      speak('Describe your iftar table', 'اوصف سفرة الفطار', 15),
      listen('A short invitation: when, where, what to bring', 'عزومة قصيرة: إمتى وفين وتجيب إيه', 'Come to our house on Friday at seven and please bring some bread.'),
      scene('invite-friend', 'Invite someone to iftar', 'اعزم حد على الفطار'),
      write('A message to thank someone for an invitation', 'رسالة شكر على عزومة', 15),
      scene('meet-neighbour', 'Meet your new neighbour', 'سلّم على جارك الجديد'),
      words('8 words for family', '8 كلمات عن العيلة'),
      speak('Explain Ramadan to a colleague abroad in 4 sentences', 'اشرح رمضان لزميل بره في 4 جمل', 20),
      scene('directions', 'Find the way', 'اسأل على الطريق'),
      listen('A phone call that changes a time', 'مكالمة بتغيّر معاد', 'Hello, our meeting is not at two any more. Can you come at half past three?'),
      write('Ask your manager for flexible hours', 'اطلب من مديرك مواعيد مرنة', 25),
      scene('supermarket-help', 'Find it in the shop', 'لاقي طلبك في السوبر ماركت'),
      speak('Halfway: say 3 things you can do now that you could not on day 1', 'نص الطريق: قول 3 حاجات بقيت تعرف تعملها', 15),
      scene('phone-booking', 'Book by phone', 'احجز بالتليفون'),
      words('8 words for time and plans', '8 كلمات عن الوقت والمواعيد'),
      speak('Explain how to make one dish, step by step', 'اشرح طريقة أكلة خطوة خطوة', 25),
      scene('late-delivery', 'Tell the truth about a late order', 'اتكلم عن طلب متأخر'),
      listen('A fast conversation at normal speed', 'كلام سريع بالسرعة العادية', 'I was going to call you last night, but I fell asleep before I finished dinner.'),
      write('Say sorry for a late reply', 'اعتذر عن رد متأخر', 20),
      scene('small-talk', 'Keep the conversation going', 'كمّل الكلام'),
      words('8 words for work', '8 كلمات عن الشغل'),
      speak('Tell a childhood memory in the past tense', 'احكي ذكرى من طفولتك بالماضي', 25),
      scene('angry-customer', 'Calm the customer', 'هدّي العميل'),
      listen('Directions with one change', 'وصف طريق فيه تغيير', 'Take the second street on the left. No, sorry, the third one, next to the bank.'),
      write('Invite a friend for Eid', 'اعزم صاحبك في العيد', 20),
      scene('shopping-return', 'Take it back', 'رجّع اللي اشتريته'),
      speak('Plan your Eid in the future tense', 'خطط للعيد بصيغة المستقبل', 20),
      speak('Repeat day 1. Hear both recordings side by side', 'عيد يوم 1 واسمع التسجيلين جنب بعض', 15),
    ]},
  // start "first-sunday": a new season on the first Sunday of every month (its id ends with the month).
  {id: 'speak-7', title: '7-day speaking challenge', titleAr: 'تحدي الكلام: 7 أيام', about: 'Seven scenes in seven days, five minutes each.', aboutAr: '7 مواقف في 7 أيام، 5 دقايق للواحد.',
    start: 'first-sunday', finish: 7, audience: 'all', live: true, freeWeek: false, days: [
      scene('cafe-order', 'Order at the café', 'اطلب في الكافيه'), scene('meet-neighbour', 'Meet your new neighbour', 'سلّم على جارك الجديد'), scene('directions', 'Find the way', 'اسأل على الطريق'),
      scene('invite-friend', 'Invite a friend', 'اعزم صاحبك'), scene('supermarket-help', 'Find it in the shop', 'لاقي طلبك في السوبر ماركت'), scene('phone-booking', 'Book by phone', 'احجز بالتليفون'), scene('small-talk', 'Keep the conversation going', 'كمّل الكلام'),
    ]},
];
