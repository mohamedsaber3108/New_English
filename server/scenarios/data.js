// FEA-12: the six practice scenes as data (server/scenarios/schema.js). Converted from client/src/data.js `scenarios`;
// ids, titles, levels, places, goals, target words, openings and hints match it (tests/scenarios.test.mjs checks).
// The facts are the only things the partner may state. They are our own scene details, written for practice; they
// describe no real airline, hotel or company. All text is English and Arabic; the judges review the wording.
const T = (en, ar) => ({en, ar});
const L = (turn, en, ar, facts = []) => ({turn, line: T(en, ar), facts});
const F = (en, ar) => ({line: T(en, ar), facts: []});
const STD_FAILURE = (n, afterTurns) => [{type: 'maxTurnsWithoutSuccess', n}, {type: 'noTargetWords', afterTurns}];

export const SCENARIOS = [
  {
    id: 'airport', level: 'A2',
    title: T('The airport', 'في المطار'),
    place: T('Terminal 2 · Check-in desk', 'المبنى 2 · مكتب تسجيل الوصول'),
    objective: T('Get your boarding pass and find your gate.', 'احصل على بطاقة الصعود واعرف بوابتك.'),
    roles: {learner: T('Passenger', 'المسافر'), partner: T('Airline agent', 'موظف شركة الطيران')},
    vocabulary: [{word: 'boarding pass', ar: 'بطاقة الصعود إلى الطائرة'}, {word: 'luggage', ar: 'الأمتعة'}, {word: 'gate', ar: 'البوابة'}, {word: 'delayed', ar: 'متأخر'}],
    grammar: ['prepositions', 'verb-tense'],
    facts: [
      {id: 'bags', ...T('You can check in one bag.', 'يمكنك تسجيل حقيبة واحدة.')},
      {id: 'delay', ...T('The flight is delayed by 45 minutes.', 'الرحلة متأخرة 45 دقيقة.')},
      {id: 'gate', ...T('Boarding is at gate 12.', 'الصعود إلى الطائرة من البوابة 12.')},
    ],
    events: [
      L(0, 'Good morning! May I see your passport and ticket, please?', 'صباح الخير! هل يمكنني رؤية جواز سفرك وتذكرتك، من فضلك؟'),
      L(1, 'Thank you. You can check in one bag. How many bags do you have?', 'شكرًا. يمكنك تسجيل حقيبة واحدة. كم حقيبة معك؟', ['bags']),
      L(2, 'I am sorry, your flight is delayed by 45 minutes.', 'عذرًا، رحلتك متأخرة 45 دقيقة.', ['delay']),
      L(3, 'Here is your boarding pass. Boarding is at gate 12.', 'تفضل بطاقة الصعود. الصعود إلى الطائرة من البوابة 12.', ['gate']),
    ],
    followUps: [F('Is there anything else I can help you with?', 'هل هناك شيء آخر يمكنني مساعدتك فيه؟')],
    success: [{type: 'usesWords', min: 2}, {type: 'asksQuestion', min: 1}, {type: 'minTurns', n: 3}],
    failure: STD_FAILURE(8, 4),
    hintPolicy: {afterTurns: 2, maxHints: 2, hint: T('Try: “Here is my passport. I have one bag.”', 'جرّب: «تفضل جواز سفري. معي حقيبة واحدة.»')},
    rubric: ['task', 'vocabulary', 'interaction'],
  },
  {
    id: 'cafe', level: 'A1', eventTurn: 1, // the twist (no more tea) comes at turn 1
    title: T('At the café', 'في المقهى'),
    place: T('The little corner café', 'المقهى الصغير عند الزاوية'),
    objective: T('Order a drink and check the price.', 'اطلب مشروبًا واسأل عن السعر.'),
    roles: {learner: T('Customer', 'الزبون'), partner: T('Barista', 'موظف المقهى')},
    vocabulary: [{word: 'order', ar: 'يطلب'}, {word: 'small', ar: 'صغير'}, {word: 'please', ar: 'من فضلك'}, {word: 'how much', ar: 'بكم'}],
    grammar: ['articles', 'word-order'],
    facts: [
      {id: 'no-tea', ...T('There is no more tea today.', 'نفد الشاي اليوم.')},
      {id: 'menu', ...T('There is coffee, juice and water.', 'لدينا قهوة وعصير وماء.')},
      {id: 'price', ...T('A small coffee costs 30 Egyptian pounds.', 'القهوة الصغيرة بـ 30 جنيهًا مصريًا.')},
    ],
    events: [
      L(0, 'Hi there! What would you like to order today?', 'أهلًا! ماذا تحب أن تطلب اليوم؟'),
      L(1, 'Sorry, there is no more tea today. We have coffee, juice and water.', 'عذرًا، نفد الشاي اليوم. لدينا قهوة وعصير وماء.', ['no-tea', 'menu']),
      L(2, 'Sure. A small coffee costs 30 Egyptian pounds.', 'بالتأكيد. القهوة الصغيرة بـ 30 جنيهًا مصريًا.', ['price']),
    ],
    followUps: [F('Would you like anything else?', 'هل تريد شيئًا آخر؟')],
    success: [{type: 'usesWords', min: 2}, {type: 'asksQuestion', min: 1}, {type: 'minTurns', n: 2}],
    failure: STD_FAILURE(6, 3),
    hintPolicy: {afterTurns: 1, maxHints: 2, hint: T('Try: “I would like a small coffee, please.”', 'جرّب: «أريد قهوة صغيرة، من فضلك.»')},
    rubric: ['task', 'vocabulary', 'interaction'],
  },
  {
    id: 'interview', level: 'B1',
    title: T('The interview', 'المقابلة'),
    place: T('A bright meeting room', 'غرفة اجتماعات مضيئة'),
    objective: T('Explain your experience with one concrete example.', 'اشرح خبرتك بمثال واحد محدد.'),
    roles: {learner: T('Candidate', 'المرشّح'), partner: T('Interviewer', 'القائم بالمقابلة')},
    vocabulary: [{word: 'experience', ar: 'خبرة'}, {word: 'project', ar: 'مشروع'}, {word: 'challenge', ar: 'تحدٍّ'}, {word: 'result', ar: 'نتيجة'}],
    grammar: ['verb-tense', 'subject-verb-agreement'],
    facts: [{id: 'job', ...T('The job is for a project coordinator.', 'الوظيفة لمنصب منسق مشاريع.')}],
    events: [
      L(0, 'Welcome! Could you tell me about yourself and one project you are proud of?', 'أهلًا بك! هل يمكنك أن تحدثني عن نفسك وعن مشروع تفخر به؟'),
      L(1, 'Thank you. What was your role in that project?', 'شكرًا. ما كان دورك في ذلك المشروع؟'),
      L(2, 'How did you handle a difficult deadline?', 'كيف تعاملت مع موعد نهائي صعب؟'),
      L(3, 'This job is for a project coordinator. Do you have any questions for us?', 'هذه الوظيفة لمنصب منسق مشاريع. هل لديك أي أسئلة لنا؟', ['job']),
    ],
    followUps: [F('Could you give me one more example?', 'هل يمكنك أن تعطيني مثالًا آخر؟')],
    success: [{type: 'usesWords', min: 2}, {type: 'longAnswer', minWords: 12}, {type: 'minTurns', n: 3}],
    failure: STD_FAILURE(8, 4),
    hintPolicy: {afterTurns: 2, maxHints: 2, hint: T('Try: “I worked on… My role was… The result was…”', 'جرّب: «عملت على... كان دوري... وكانت النتيجة...»')},
    rubric: ['task', 'vocabulary', 'clarity'],
  },
  {
    id: 'investor', level: 'B2',
    title: T('Pitch your idea', 'اعرض فكرتك'),
    place: T('Founders’ meeting room', 'غرفة اجتماعات المؤسسين'),
    objective: T('Deliver a clear 60-second pitch and answer a challenge.', 'قدّم عرضًا واضحًا في 60 ثانية وأجب عن سؤال صعب.'),
    roles: {learner: T('Founder', 'المؤسس'), partner: T('Investor', 'المستثمر')},
    vocabulary: [{word: 'market', ar: 'السوق'}, {word: 'revenue', ar: 'الإيرادات'}, {word: 'growth', ar: 'النمو'}, {word: 'traction', ar: 'دليل على إقبال العملاء'}],
    grammar: ['articles', 'word-order'],
    facts: [{id: 'one-minute', ...T('The founder has one minute.', 'لدى المؤسس دقيقة واحدة.')}],
    events: [
      L(0, 'You have one minute. What problem are you solving, and for whom?', 'لديك دقيقة واحدة. ما المشكلة التي تحلها، ولمن؟', ['one-minute']),
      L(1, 'How does your solution work?', 'كيف يعمل الحل الذي تقدمه؟'),
      L(2, 'What evidence shows customers need this?', 'ما الدليل على أن العملاء يحتاجون إلى هذا؟'),
      L(3, 'Thank you. What would you do with the investment?', 'شكرًا. ماذا ستفعل بالاستثمار؟'),
    ],
    followUps: [F('Can you make that more specific?', 'هل يمكنك أن توضح ذلك أكثر؟')],
    success: [{type: 'usesWords', min: 3}, {type: 'longAnswer', minWords: 15}, {type: 'minTurns', n: 3}],
    failure: STD_FAILURE(8, 4),
    hintPolicy: {afterTurns: 2, maxHints: 2, hint: T('Try: “We help [customer] solve [problem] by [solution].”', 'جرّب: «نساعد [العميل] على حل [المشكلة] عن طريق [الحل].»')},
    rubric: ['task', 'vocabulary', 'clarity'],
  },
  {
    id: 'hotel', level: 'A2',
    title: T('Hotel check-in', 'تسجيل الوصول في الفندق'),
    place: T('Hotel reception', 'استقبال الفندق'),
    objective: T('Find your reservation and request a suitable room.', 'اعثر على حجزك واطلب غرفة مناسبة.'),
    roles: {learner: T('Guest', 'النزيل'), partner: T('Receptionist', 'موظف الاستقبال')},
    vocabulary: [{word: 'reservation', ar: 'حجز'}, {word: 'booking', ar: 'حجز مسبق'}, {word: 'room', ar: 'غرفة'}, {word: 'available', ar: 'متاح'}],
    grammar: ['prepositions', 'articles'],
    facts: [
      {id: 'not-ready', ...T('The room will be ready in one hour.', 'ستكون الغرفة جاهزة بعد ساعة.')},
      {id: 'bags', ...T('Guests can leave their bags at reception.', 'يمكن للنزلاء ترك حقائبهم في الاستقبال.')},
    ],
    events: [
      L(0, 'Good evening. Do you have a reservation with us?', 'مساء الخير. هل لديك حجز لدينا؟'),
      L(1, 'Thank you. Let me check your booking.', 'شكرًا. دعني أتحقق من حجزك.'),
      L(2, 'I am sorry, the room is not ready yet. It will be ready in one hour.', 'عذرًا، الغرفة ليست جاهزة بعد. ستكون جاهزة بعد ساعة.', ['not-ready']),
      L(3, 'You can leave your bags at reception.', 'يمكنك ترك حقائبك في الاستقبال.', ['bags']),
    ],
    followUps: [F('Is there anything else you need?', 'هل تحتاج إلى أي شيء آخر؟')],
    success: [{type: 'usesWords', min: 2}, {type: 'asksQuestion', min: 1}, {type: 'minTurns', n: 3}],
    failure: STD_FAILURE(8, 4),
    hintPolicy: {afterTurns: 2, maxHints: 2, hint: T('Try: “Yes, I booked a room for two nights.”', 'جرّب: «نعم، حجزت غرفة لليلتين.»')},
    rubric: ['task', 'vocabulary', 'interaction'],
  },
  {
    id: 'client', level: 'B1',
    title: T('Freelancer & client', 'المستقل والعميل'),
    place: T('Project kickoff call', 'مكالمة بدء المشروع'),
    objective: T('Ask two clarifying questions and agree on a next step.', 'اطرح سؤالين للتوضيح واتفق على الخطوة التالية.'),
    roles: {learner: T('Freelancer', 'المستقل'), partner: T('Client', 'العميل')},
    vocabulary: [{word: 'brief', ar: 'وصف المهمة'}, {word: 'deadline', ar: 'الموعد النهائي'}, {word: 'scope', ar: 'نطاق العمل'}, {word: 'deliverable', ar: 'ما سيتم تسليمه'}],
    grammar: ['verb-tense', 'prepositions'],
    facts: [
      {id: 'page', ...T('The client needs a new landing page.', 'يحتاج العميل إلى صفحة هبوط جديدة.')},
      {id: 'goal', ...T('The main goal of the page is more sign-ups.', 'الهدف الرئيسي من الصفحة زيادة التسجيلات.')},
      {id: 'deadline', ...T('The new deadline is in two weeks.', 'الموعد النهائي الجديد بعد أسبوعين.')},
    ],
    events: [
      L(0, 'Thanks for joining. We need a new landing page. Where should we start?', 'شكرًا لانضمامك. نحتاج إلى صفحة هبوط جديدة. من أين نبدأ؟', ['page']),
      L(1, 'Good question. The main goal is more sign-ups.', 'سؤال جيد. الهدف الرئيسي زيادة التسجيلات.', ['goal']),
      L(2, 'We need to move the deadline: it is now in two weeks.', 'نحتاج إلى تغيير الموعد النهائي: أصبح بعد أسبوعين.', ['deadline']),
      L(3, 'What can you deliver by then?', 'ماذا يمكنك أن تسلّم بحلول ذلك الوقت؟'),
    ],
    followUps: [F('What do you suggest as the next step?', 'ماذا تقترح كخطوة تالية؟')],
    success: [{type: 'asksQuestion', min: 2}, {type: 'usesWords', min: 2}, {type: 'minTurns', n: 3}],
    failure: STD_FAILURE(8, 4),
    hintPolicy: {afterTurns: 2, maxHints: 2, hint: T('Try: “What is the main goal, and when do you need the first draft?”', 'جرّب: «ما الهدف الرئيسي، ومتى تحتاج إلى المسودة الأولى؟»')},
    rubric: ['task', 'interaction', 'clarity'],
  },
];
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
deepFreeze(SCENARIOS);
export const scenarioById = id => SCENARIOS.find(s => s.id === id) || null;
