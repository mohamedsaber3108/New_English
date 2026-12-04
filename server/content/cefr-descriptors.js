// FEA-4: CEFR can-do descriptors per skill and level, as data (English and Arabic).
//
// Source: every descriptor below is WRITTEN BY US for this platform, as concrete tasks from its own scenes (a travel
// desk, a job interview, a chat with a colleague, a lesson task). It uses the CEFR level names (A1 to C2) and the
// skill areas the CEFR names. It is meant to share no wording with the Council of Europe descriptors, but that is our
// intent, not a checked fact: the owner should confirm it before use. Until then the registry row 'cefr-descriptors'
// in server/sources.js says "owner confirmation pending", and server/cefr.js loadDescriptors() refuses to load.
//
// Each entry: id (stable, never reused or renumbered), level, skill, en, ar, source. Checked by server/cefr.js.
// READERS MUST USE loadDescriptors() (or descriptorsFor()) from server/cefr.js, never this raw list: the loader is what
// checks the data and refuses it while the owner's confirmation is pending.
export const SOURCE_OWN = 'usam-own';

const rows = [
  // listening
  ['listening', 'A1', 'When someone speaks slowly about my name, age or family, I can pick out the words I know.', 'عندما يتكلم شخص ببطء عن اسمي أو عمري أو عائلتي، ألتقط الكلمات التي أعرفها.'],
  ['listening', 'A2', 'At a station or in a shop I can get the key detail of a short announcement, such as a platform number or a price.', 'في المحطة أو المتجر ألتقط المعلومة المهمة في إعلان قصير، مثل رقم الرصيف أو السعر.'],
  ['listening', 'B1', 'I can follow a colleague explaining a task I know, and say back the main steps.', 'أتابع زميلًا يشرح مهمة أعرفها، وأعيد عليه الخطوات الرئيسية.'],
  ['listening', 'B2', 'I can keep up with a meeting or a podcast in my field at normal speed and tell what each speaker thinks.', 'أتابع اجتماعًا أو بودكاست في مجالي بسرعة عادية، وأعرف رأي كل متحدث.'],
  ['listening', 'C1', 'In a long work meeting that jumps between points, I can keep up and still say what the speaker is really after.', 'في اجتماع عمل طويل يقفز بين النقاط أواكب الحديث، وأستطيع أن أقول ما يريده المتحدث فعلًا.'],
  ['listening', 'C2', 'At a busy travel desk I can follow a fast three-way exchange between two agents and a caller, slang and accents included, and act on it.', 'عند مكتب سفر مزدحم أتابع حوارًا سريعًا بين موظفَين ومتصل، بما فيه من عامية ولهجات، وأتصرف بناءً عليه.'],
  // reading
  ['reading', 'A1', "I can read the instructions in a lesson task, such as 'Listen', 'Choose' and 'Next', and do what they say.", 'أقرأ التعليمات في مهمة الدرس، مثل «استمع» و«اختر» و«التالي»، وأنفذ ما تطلبه.'],
  ['reading', 'A2', 'I can look at a boarding pass or a booking email and find my gate, my seat or my check-in time.', 'أنظر إلى بطاقة صعود أو رسالة حجز وأجد البوابة أو المقعد أو موعد تسجيل الدخول.'],
  ['reading', 'B1', 'I can read a work email or a short blog post and tell what happened and how the writer feels.', 'أقرأ رسالة عمل أو تدوينة قصيرة وأعرف ما حدث وشعور الكاتب.'],
  ['reading', 'B2', "I can read a news analysis and explain the writer's argument and where I agree or disagree.", 'أقرأ تحليلًا إخباريًا وأشرح حجة الكاتب وأين أتفق معه أو أختلف.'],
  ['reading', 'C1', 'I can read the long contract or staff handbook for a new job and point out which clauses change my day-to-day work.', 'أقرأ العقد أو دليل الموظفين الطويل لوظيفة جديدة وأحدد البنود التي تغيّر عملي اليومي.'],
  ['reading', 'C2', 'In a lesson task I can read a hard essay, a legal clause or a poem and explain what it implies and how it sounds.', 'في مهمة درس أقرأ مقالًا صعبًا أو بندًا قانونيًا أو قصيدة، وأشرح ما يلمّح إليه وكيف يبدو وقعه.'],
  // spoken interaction
  ['spoken-interaction', 'A1', "I can greet someone, answer 'What is your name?' and 'Where are you from?', and ask the same back, with help.", 'أحيي شخصًا، وأجيب عن «ما اسمك؟» و«من أين أنت؟»، وأسأله السؤال نفسه، مع بعض المساعدة.'],
  ['spoken-interaction', 'A2', 'I can order food, buy a ticket or ask the way, and manage a short chat about my day.', 'أطلب طعامًا أو أشتري تذكرة أو أسأل عن الطريق، وأدير دردشة قصيرة عن يومي.'],
  ['spoken-interaction', 'B1', 'At a hotel desk I can sort out a problem with my booking, such as a wrong room or a missing night.', 'عند مكتب الفندق أحل مشكلة في حجزي، مثل غرفة خاطئة أو ليلة ناقصة.'],
  ['spoken-interaction', 'B2', 'In a discussion I can give my opinion, ask follow-up questions and answer objections without long pauses.', 'في النقاش أبدي رأيي وأطرح أسئلة متابعة وأرد على الاعتراضات دون توقف طويل.'],
  ['spoken-interaction', 'C1', 'I can negotiate, persuade and joke in a meeting, choosing words quickly to fit the moment.', 'أتفاوض وأقنع وأمزح في اجتماع، وأختار الكلمات بسرعة بما يناسب اللحظة.'],
  ['spoken-interaction', 'C2', 'In a heated or relaxed chat with a colleague, I can read the mood and adjust how I speak.', 'في دردشة مع زميل، محتدمة كانت أو هادئة، أقرأ الجو العام وأضبط طريقة كلامي بسلاسة.'],
  // spoken production
  ['spoken-production', 'A1', 'I can say a few sentences about myself: my name, my city and what I like.', 'أقول بضع جمل عن نفسي: اسمي ومدينتي وما أحبه.'],
  ['spoken-production', 'A2', 'I can describe my daily routine or my last weekend in a few connected sentences.', 'أصف يومي المعتاد أو عطلتي الأخيرة في بضع جمل مترابطة.'],
  ['spoken-production', 'B1', 'I can tell the story of a trip or an event in order, and say why I liked it or not.', 'أحكي قصة رحلة أو حدث بالترتيب، وأقول لماذا أعجبني أو لم يعجبني.'],
  ['spoken-production', 'B2', 'I can give a short presentation on a topic in my field and compare two options with reasons.', 'أقدم عرضًا قصيرًا في موضوع من مجالي وأقارن بين خيارين مع ذكر الأسباب.'],
  ['spoken-production', 'C1', 'I can walk a colleague through a messy project in a few minutes, from the problem to the plan, and close by saying what I need from them.', 'أشرح لزميل مشروعًا متشابكًا في دقائق، من المشكلة إلى الخطة، وأختم بما أحتاجه منه.'],
  ['spoken-production', 'C2', 'In a job interview I can answer an open question at length, pick the story that suits this employer, and leave the panel with my two strongest points.', 'في مقابلة عمل أجيب عن سؤال مفتوح بإسهاب، وأختار القصة التي تناسب جهة العمل، وأترك لدى اللجنة أقوى نقطتين عندي.'],
  // writing
  ['writing', 'A1', 'I can write a short sentence to introduce myself and fill in my details on a sign-up form.', 'أكتب جملة قصيرة أعرّف فيها بنفسي، وأملأ بياناتي في نموذج تسجيل.'],
  ['writing', 'A2', 'I can send a colleague a two-line chat message to say that I will be late and when I will get there.', 'أرسل لزميل رسالة دردشة من سطرين أقول فيها أنني سأتأخر ومتى سأصل.'],
  ['writing', 'B1', 'I can write an email telling a friend about something that happened, in clear paragraphs.', 'أكتب رسالة لصديق أحكي فيها ما حدث، في فقرات واضحة.'],
  ['writing', 'B2', 'I can write a structured email or short essay that makes an argument with examples and a conclusion.', 'أكتب رسالة منظمة أو مقالًا قصيرًا يعرض حجة بأمثلة وخلاصة.'],
  ['writing', 'C1', 'After a job interview I can write a follow-up email that thanks the panel, gives a better answer to a question I fumbled, and still sounds like me.', 'بعد مقابلة عمل أكتب رسالة متابعة أشكر فيها اللجنة، وأقدم إجابة أفضل عن سؤال تعثرت فيه، وبأسلوب يشبهني.'],
  ['writing', 'C2', 'I can write the lesson notes or the trip guide that other learners will use, so clear that they need no extra help.', 'أكتب ملاحظات درس أو دليل رحلة يستخدمه متعلمون آخرون، بوضوح يغنيهم عن أي مساعدة إضافية.'],
  // online interaction
  ['online-interaction', 'A1', 'I can send a short hello or a thumbs-up reply in a chat, and share one or two facts about myself.', 'أرسل تحية قصيرة أو ردًا بعلامة إعجاب في دردشة، وأشارك معلومة أو اثنتين عن نفسي.'],
  ['online-interaction', 'A2', 'I can use a group chat to agree a time and a place with friends, using short messages.', 'أستخدم دردشة جماعية لأتفق مع أصدقائي على وقت ومكان، برسائل قصيرة.'],
  ['online-interaction', 'B1', 'I can comment on a post or a forum thread about a topic I know, and ask others to clarify.', 'أعلق على منشور أو موضوع في منتدى عن شيء أعرفه، وأطلب من الآخرين التوضيح.'],
  ['online-interaction', 'B2', 'I can work with teammates in a shared online document or chat, keep things moving and disagree politely.', 'أعمل مع زملائي في مستند أو دردشة مشتركة على الإنترنت، وأدفع العمل للأمام، وأختلف بأدب.'],
  ['online-interaction', 'C1', 'I can keep up with fast chats and video calls, adapt my tone to the group and catch irony.', 'أواكب الدردشات السريعة ومكالمات الفيديو، وأضبط نبرتي بما يناسب المجموعة، وألتقط السخرية.'],
  ['online-interaction', 'C2', 'I can run an online discussion with many people, spot confusion early and keep everyone on track.', 'أدير نقاشًا على الإنترنت مع أشخاص كثيرين، وألاحظ الالتباس مبكرًا، وأحافظ على تركيز الجميع.'],
  // mediation
  ['mediation', 'A1', 'At the travel desk I can read a gate number or a time off the screen and tell the friend travelling with me.', 'عند مكتب السفر أقرأ رقم البوابة أو الموعد من الشاشة وأخبر صديقي المسافر معي.'],
  ['mediation', 'A2', 'I can tell a colleague in a few simple words what the note on the office door asks us to do.', 'أخبر زميلًا بكلمات قليلة وبسيطة بما تطلبه منا الورقة المعلقة على باب المكتب.'],
  ['mediation', 'B1', 'I can sum up the main points of a clear text or talk on a familiar topic for someone else, in English or Arabic.', 'ألخص النقاط الرئيسية لنص أو حديث واضح عن موضوع مألوف لشخص آخر، بالإنجليزية أو العربية.'],
  ['mediation', 'B2', 'I can explain the key points of a detailed text in my field to a group and help them agree on what it means.', 'أشرح النقاط الأساسية لنص مفصل في مجالي لمجموعة، وأساعدهم على الاتفاق على معناه.'],
  ['mediation', 'C1', 'I can explain complex ideas to people with different backgrounds and help clear up misunderstandings between them.', 'أشرح أفكارًا معقدة لأشخاص من خلفيات مختلفة، وأساعد على إزالة سوء الفهم بينهم.'],
  ['mediation', 'C2', 'I can carry the meaning, tone and cultural sense of a complex text or talk across to any audience accurately.', 'أنقل المعنى والنبرة والدلالة الثقافية لنص أو حديث معقد إلى أي جمهور بدقة.'],
  // strategies
  ['strategies', 'A1', "When I do not understand, I can say 'Sorry?' or 'Can you repeat?' and use gestures.", 'عندما لا أفهم أقول «عفوًا؟» أو «هل يمكنك أن تعيد؟» وأستعين بالإشارات.'],
  ['strategies', 'A2', 'If I do not know a word, I can use a simpler one or point, and check that I was understood.', 'إذا لم أعرف كلمة أستخدم كلمة أبسط أو أشير، وأتأكد أن الآخر فهمني.'],
  ['strategies', 'B1', 'If I forget the word for a part in a lesson task, I can explain what it does.', 'إذا نسيت اسم جزء في مهمة الدرس، أشرح ما يفعله.'],
  ['strategies', 'B2', "When I need a moment in a call, I can say 'let me think' and then give a clear answer.", 'عندما أحتاج لحظة في مكالمة، أقول «دعني أفكر» ثم أقدم إجابة واضحة.'],
  ['strategies', 'C1', 'At a job interview, if a sentence goes wrong halfway, I can stop, say it a different way and carry on, and the panel still follows me.', 'في مقابلة عمل، إذا تعثرت جملة في منتصفها أتوقف وأقولها بطريقة أخرى وأكمل، وتظل اللجنة تتابعني.'],
  ['strategies', 'C2', 'When the exact word will not come in a fast talk with a colleague, I can use a neighbouring one and keep my point clear.', 'عندما لا تحضرني الكلمة الدقيقة في حديث سريع مع زميل، أستخدم كلمة قريبة منها وتبقى فكرتي واضحة.'],
];

export const DESCRIPTORS = rows.map(([skill, level, en, ar]) => ({id: `cefr.${skill}.${level.toLowerCase()}.1`, level, skill, en, ar, source: SOURCE_OWN}));
