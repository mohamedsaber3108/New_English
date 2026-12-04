// FEA-4: CEFR can-do descriptors per skill and level, as data (English and Arabic).
//
// Source: every descriptor below is OUR OWN WORDING (USAM), written for this platform as concrete tasks from its own
// scenes (travel, work, study, chat). It uses the CEFR level names (A1 to C2) and the skill areas the CEFR names, but
// it is not Council of Europe text: no CoE descriptor is copied, paraphrased line by line or translated. The CoE
// descriptor licence is not confirmed in this repo (docs/CEFR.md), so none of its text is used. Registered in
// server/sources.js as 'cefr-descriptors'.
//
// Each entry: id (stable, never reused or renumbered), level, skill, en, ar, source. Checked by server/cefr.js.
export const SOURCE_OWN = 'usam-own';

const rows = [
  // listening
  ['listening', 'A1', 'When someone speaks slowly about my name, age or family, I can pick out the words I know.', 'عندما يتكلم شخص ببطء عن اسمي أو عمري أو عائلتي، ألتقط الكلمات التي أعرفها.'],
  ['listening', 'A2', 'At a station or in a shop I can get the key detail of a short announcement, such as a platform number or a price.', 'في المحطة أو المتجر ألتقط المعلومة المهمة في إعلان قصير، مثل رقم الرصيف أو السعر.'],
  ['listening', 'B1', 'I can follow a colleague explaining a task I know, and say back the main steps.', 'أتابع زميلًا يشرح مهمة أعرفها، وأعيد عليه الخطوات الرئيسية.'],
  ['listening', 'B2', 'I can keep up with a meeting or a podcast in my field at normal speed and tell what each speaker thinks.', 'أتابع اجتماعًا أو بودكاست في مجالي بسرعة عادية، وأعرف رأي كل متحدث.'],
  ['listening', 'C1', 'I can follow a long lecture or a fast group conversation and work out what people mean but do not say.', 'أتابع محاضرة طويلة أو حوارًا جماعيًا سريعًا، وأستنتج ما يقصده المتحدثون دون أن يقولوه.'],
  ['listening', 'C2', 'I can follow fast talk in films, debates or unfamiliar accents with little effort, after a short time to adjust.', 'أتابع الكلام السريع في الأفلام والمناظرات واللهجات غير المألوفة بجهد قليل، بعد وقت قصير للتعود.'],
  // reading
  ['reading', 'A1', 'I can read a name tag, a shop sign or a short form and know what it asks for.', 'أقرأ بطاقة اسم أو لافتة متجر أو نموذجًا قصيرًا وأعرف المطلوب منه.'],
  ['reading', 'A2', 'I can scan a menu, a bus timetable or a short text message and find the one fact I need.', 'أتصفح قائمة طعام أو جدول حافلات أو رسالة قصيرة وأجد المعلومة التي أحتاجها.'],
  ['reading', 'B1', 'I can read a work email or a short blog post and tell what happened and how the writer feels.', 'أقرأ رسالة عمل أو تدوينة قصيرة وأعرف ما حدث وشعور الكاتب.'],
  ['reading', 'B2', "I can read a news analysis and explain the writer's argument and where I agree or disagree.", 'أقرأ تحليلًا إخباريًا وأشرح حجة الكاتب وأين أتفق معه أو أختلف.'],
  ['reading', 'C1', 'I can read long reports and novels and notice how tone and style change the meaning.', 'أقرأ تقارير وروايات طويلة وألاحظ كيف تغيّر النبرة والأسلوب المعنى.'],
  ['reading', 'C2', 'I can read dense academic, legal or literary writing comfortably and pick up humour and wordplay.', 'أقرأ كتابات أكاديمية أو قانونية أو أدبية كثيفة براحة، وألتقط الفكاهة والتلاعب بالألفاظ.'],
  // spoken interaction
  ['spoken-interaction', 'A1', "I can greet someone, answer 'What is your name?' and 'Where are you from?', and ask the same back, with help.", 'أحيي شخصًا، وأجيب عن «ما اسمك؟» و«من أين أنت؟»، وأسأله السؤال نفسه، مع بعض المساعدة.'],
  ['spoken-interaction', 'A2', 'I can order food, buy a ticket or ask the way, and manage a short chat about my day.', 'أطلب طعامًا أو أشتري تذكرة أو أسأل عن الطريق، وأدير دردشة قصيرة عن يومي.'],
  ['spoken-interaction', 'B1', 'I can sort out a problem at a hotel or an airport and keep a casual chat going on topics I know.', 'أحل مشكلة في فندق أو مطار، وأحافظ على دردشة عادية في موضوعات أعرفها.'],
  ['spoken-interaction', 'B2', 'In a discussion I can give my opinion, ask follow-up questions and answer objections without long pauses.', 'في النقاش أبدي رأيي وأطرح أسئلة متابعة وأرد على الاعتراضات دون توقف طويل.'],
  ['spoken-interaction', 'C1', 'I can negotiate, persuade and joke in a meeting, choosing words quickly to fit the moment.', 'أتفاوض وأقنع وأمزح في اجتماع، وأختار الكلمات بسرعة بما يناسب اللحظة.'],
  ['spoken-interaction', 'C2', 'I can hold my own in any conversation, sensing nuance and shifting register as naturally as in my first language.', 'أثبت حضوري في أي محادثة، وألتقط الفروق الدقيقة وأغيّر مستوى اللغة بطبيعية كما في لغتي الأولى.'],
  // spoken production
  ['spoken-production', 'A1', 'I can say a few sentences about myself: my name, my city and what I like.', 'أقول بضع جمل عن نفسي: اسمي ومدينتي وما أحبه.'],
  ['spoken-production', 'A2', 'I can describe my daily routine or my last weekend in a few connected sentences.', 'أصف يومي المعتاد أو عطلتي الأخيرة في بضع جمل مترابطة.'],
  ['spoken-production', 'B1', 'I can tell the story of a trip or an event in order, and say why I liked it or not.', 'أحكي قصة رحلة أو حدث بالترتيب، وأقول لماذا أعجبني أو لم يعجبني.'],
  ['spoken-production', 'B2', 'I can give a short presentation on a topic in my field and compare two options with reasons.', 'أقدم عرضًا قصيرًا في موضوع من مجالي وأقارن بين خيارين مع ذكر الأسباب.'],
  ['spoken-production', 'C1', 'I can give a well-organised talk on a complex topic, expand on details and end with a clear summary.', 'ألقي حديثًا منظمًا في موضوع معقد، وأتوسع في التفاصيل، وأختم بملخص واضح.'],
  ['spoken-production', 'C2', 'I can speak at length on any topic in a style that fits the audience, so that my main points stay with them.', 'أتحدث طويلًا في أي موضوع بأسلوب يناسب الجمهور، بحيث تبقى نقاطي الرئيسية في أذهانهم.'],
  // writing
  ['writing', 'A1', 'I can write a short sentence to introduce myself and fill in my details on a sign-up form.', 'أكتب جملة قصيرة أعرّف فيها بنفسي، وأملأ بياناتي في نموذج تسجيل.'],
  ['writing', 'A2', 'I can write a short text message or note to arrange a meeting, say thank you, or explain that I am late.', 'أكتب رسالة قصيرة أو ملاحظة لترتيب لقاء أو للشكر أو لأوضح أنني متأخر.'],
  ['writing', 'B1', 'I can write an email telling a friend about something that happened, in clear paragraphs.', 'أكتب رسالة لصديق أحكي فيها ما حدث، في فقرات واضحة.'],
  ['writing', 'B2', 'I can write a structured email or short essay that makes an argument with examples and a conclusion.', 'أكتب رسالة منظمة أو مقالًا قصيرًا يعرض حجة بأمثلة وخلاصة.'],
  ['writing', 'C1', 'I can write a clear report or proposal on a complex topic and adjust the tone for my reader.', 'أكتب تقريرًا أو مقترحًا واضحًا في موضوع معقد وأضبط النبرة بما يناسب القارئ.'],
  ['writing', 'C2', 'I can write polished texts of any kind, such as reviews or formal letters, that read naturally to an expert reader.', 'أكتب نصوصًا متقنة من أي نوع، مثل المراجعات أو الرسائل الرسمية، تبدو طبيعية لقارئ خبير.'],
  // online interaction
  ['online-interaction', 'A1', 'I can send a short hello or a thumbs-up reply in a chat, and share one or two facts about myself.', 'أرسل تحية قصيرة أو ردًا بعلامة إعجاب في دردشة، وأشارك معلومة أو اثنتين عن نفسي.'],
  ['online-interaction', 'A2', 'I can use a group chat to agree a time and a place with friends, using short messages.', 'أستخدم دردشة جماعية لأتفق مع أصدقائي على وقت ومكان، برسائل قصيرة.'],
  ['online-interaction', 'B1', 'I can comment on a post or a forum thread about a topic I know, and ask others to clarify.', 'أعلق على منشور أو موضوع في منتدى عن شيء أعرفه، وأطلب من الآخرين التوضيح.'],
  ['online-interaction', 'B2', 'I can work with teammates in a shared online document or chat, keep things moving and disagree politely.', 'أعمل مع زملائي في مستند أو دردشة مشتركة على الإنترنت، وأدفع العمل للأمام، وأختلف بأدب.'],
  ['online-interaction', 'C1', 'I can keep up with fast chats and video calls, adapt my tone to the group and catch irony.', 'أواكب الدردشات السريعة ومكالمات الفيديو، وأضبط نبرتي بما يناسب المجموعة، وألتقط السخرية.'],
  ['online-interaction', 'C2', 'I can run an online discussion with many people, spot confusion early and keep everyone on track.', 'أدير نقاشًا على الإنترنت مع أشخاص كثيرين، وألاحظ الالتباس مبكرًا، وأحافظ على تركيز الجميع.'],
  // mediation
  ['mediation', 'A1', 'I can pass on a name, a number or a time from one person to another.', 'أنقل اسمًا أو رقمًا أو موعدًا من شخص إلى آخر.'],
  ['mediation', 'A2', 'I can tell someone in simple words what a short notice or sign says.', 'أخبر شخصًا بكلمات بسيطة بما يقوله إشعار أو لافتة قصيرة.'],
  ['mediation', 'B1', 'I can sum up the main points of a clear text or talk on a familiar topic for someone else, in English or Arabic.', 'ألخص النقاط الرئيسية لنص أو حديث واضح عن موضوع مألوف لشخص آخر، بالإنجليزية أو العربية.'],
  ['mediation', 'B2', 'I can explain the key points of a detailed text in my field to a group and help them agree on what it means.', 'أشرح النقاط الأساسية لنص مفصل في مجالي لمجموعة، وأساعدهم على الاتفاق على معناه.'],
  ['mediation', 'C1', 'I can explain complex ideas to people with different backgrounds and help clear up misunderstandings between them.', 'أشرح أفكارًا معقدة لأشخاص من خلفيات مختلفة، وأساعد على إزالة سوء الفهم بينهم.'],
  ['mediation', 'C2', 'I can carry the meaning, tone and cultural sense of a complex text or talk across to any audience accurately.', 'أنقل المعنى والنبرة والدلالة الثقافية لنص أو حديث معقد إلى أي جمهور بدقة.'],
  // strategies
  ['strategies', 'A1', "When I do not understand, I can say 'Sorry?' or 'Can you repeat?' and use gestures.", 'عندما لا أفهم أقول «عفوًا؟» أو «هل تكرر؟» وأستعين بالإشارات.'],
  ['strategies', 'A2', 'If I do not know a word, I can use a simpler one or point, and check that I was understood.', 'إذا لم أعرف كلمة أستخدم كلمة أبسط أو أشير، وأتأكد أن الآخر فهمني.'],
  ['strategies', 'B1', 'I can describe a thing when I cannot name it, and fix my own mistake when I see confusion.', 'أصف الشيء عندما لا أعرف اسمه، وأصحح خطئي عندما أرى ارتباكًا.'],
  ['strategies', 'B2', 'I can use fillers to gain time, plan my next point and rephrase when a message is not landing.', 'أستخدم كلمات الحشو لكسب الوقت، وأخطط لنقطتي التالية، وأعيد الصياغة عندما لا تصل رسالتي.'],
  ['strategies', 'C1', 'When I lose my way in a sentence I can restart it in another form without breaking the flow.', 'عندما أتوه في جملة أبدأها من جديد بصيغة أخرى دون أن ينقطع الكلام.'],
  ['strategies', 'C2', 'I can swap in another word or idiom on the spot so that nobody notices I was searching.', 'أضع كلمة أو تعبيرًا بديلًا في الحال فلا يلاحظ أحد أنني كنت أبحث.'],
];

export const DESCRIPTORS = rows.map(([skill, level, en, ar]) => ({id: `cefr.${skill}.${level.toLowerCase()}.1`, level, skill, en, ar, source: SOURCE_OWN}));
